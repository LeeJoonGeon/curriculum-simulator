/*
 * 학점 배당표(서울시교육청 표준 양식) → 시뮬레이터용 JSON 변환기
 * 브라우저(window.CurriculumParser)와 Node(require) 양쪽에서 사용.
 * 입력: SheetJS workbook 객체
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CurriculumParser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const norm = (v) => (v == null ? '' : String(v)).replace(/\s+/g, '');
  // 헤더 앞 번호(예: '1)과목유형', '3)비고')는 떼고 비교
  const hnorm = (v) => norm(v).replace(/^\d+\)/, '');
  const clean = (v) => (v == null ? '' : String(v)).replace(/\s+/g, ' ').trim();

  // 교과(군) 이름 정규화
  function normSubjectGroup(raw) {
    const s = norm(raw);
    if (!s) return '';
    if (s.startsWith('국어')) return '국어';
    if (s.startsWith('수학')) return '수학';
    if (s.startsWith('영어')) return '영어';
    if (s.startsWith('사회') || s.includes('역사/도덕')) return '사회';
    if (s.startsWith('과학')) return '과학';
    if (s.startsWith('체육')) return '체육';
    if (s.startsWith('예술')) return '예술';
    if (s.includes('기술') || s.includes('정보')) return '기술·가정/정보';
    if (s.includes('제2외국어') || s.includes('한문')) return '제2외국어/한문';
    if (s.startsWith('교양')) return '교양';
    return clean(raw);
  }

  function cellValue(ws, r, c, XLSX) {
    const cell = ws[XLSX.utils.encode_cell({ r, c })];
    if (!cell) return null;
    return cell.v !== undefined ? cell.v : null;
  }

  // 병합 셀이면 좌상단 값을 돌려준다
  function mergedValue(ws, r, c, XLSX) {
    const v = cellValue(ws, r, c, XLSX);
    if (v !== null && v !== '') return v;
    for (const m of ws['!merges'] || []) {
      if (r >= m.s.r && r <= m.e.r && c >= m.s.c && c <= m.e.c) {
        return cellValue(ws, m.s.r, m.s.c, XLSX);
      }
    }
    return null;
  }

  function findSheet(wb, XLSX) {
    // '구분' + '과목' 헤더와 '학기' 행이 있는 시트를 찾는다
    let best = null;
    for (const name of wb.SheetNames) {
      const ws = wb.Sheets[name];
      if (!ws['!ref']) continue;
      const range = XLSX.utils.decode_range(ws['!ref']);
      for (let r = range.s.r; r <= Math.min(range.e.r, 15); r++) {
        let hasGubun = false, hasSubject = false;
        for (let c = range.s.c; c <= Math.min(range.e.c, 20); c++) {
          const v = hnorm(cellValue(ws, r, c, XLSX));
          if (v === '구분') hasGubun = true;
          if (v === '과목') hasSubject = true;
        }
        if (hasGubun && hasSubject) {
          if (!best || /입학/.test(name)) best = { name, headerRow: r };
          break;
        }
      }
    }
    return best;
  }

  function parse(wb, XLSX, opts = {}) {
    const found = findSheet(wb, XLSX);
    if (!found) throw new Error('배당표 시트를 찾지 못했습니다. (구분/과목 헤더가 있는 시트가 필요합니다)');
    const ws = wb.Sheets[found.name];
    const range = XLSX.utils.decode_range(ws['!ref']);
    const H = found.headerRow;
    const warnings = [];

    // 헤더 열 찾기
    const col = {};
    for (let c = range.s.c; c <= range.e.c; c++) {
      const v = hnorm(cellValue(ws, H, c, XLSX));
      if (v === '구분') col.gubun = c;
      else if (v.startsWith('교과')) col.group = c;
      else if (v.startsWith('과목유형')) col.type = c;
      else if (v === '과목') col.subject = c;
      else if (v === '기본학점') col.base = c;
      else if (v === '운영학점') col.credits = c;
      else if (v === '비고') col.note = c;
      else if (v.startsWith('과목개설')) col.openType = c;
      else if (v === '이수학점') col.groupCredits = c;
      else if (v.startsWith('필수이수')) col.required = c;
    }
    ['gubun', 'group', 'subject', 'credits'].forEach((k) => {
      if (col[k] == null) throw new Error('헤더 열을 찾지 못했습니다: ' + k);
    });

    // 학기 열: 헤더행의 'N학년' 아래 '1학기/2학기'
    const semCols = []; // {c, grade, sem}
    let gradeAt = null;
    for (let c = range.s.c; c <= range.e.c; c++) {
      const g = norm(mergedValue(ws, H, c, XLSX));
      const m = g.match(/^(\d)학년$/);
      if (m) gradeAt = +m[1]; else gradeAt = null;
      if (!gradeAt) continue;
      for (let rr = H + 1; rr <= H + 3; rr++) {
        const s = norm(cellValue(ws, rr, c, XLSX));
        const sm = s.match(/^(\d)학기$/);
        if (sm) { semCols.push({ c, grade: gradeAt, sem: +sm[1] }); break; }
      }
    }
    if (semCols.length !== 6) warnings.push('학기 열이 6개가 아닙니다(' + semCols.length + '개).');
    const semKey = (sc) => sc.grade + '-' + sc.sem;

    // 본문
    let title = clean(cellValue(ws, 0, 0, XLSX));
    let subtitle = clean(cellValue(ws, 1, 0, XLSX));
    const schoolName = opts.schoolName || (title.match(/^(\S+?고등학교|\S+?고)/) || [])[1] || title;

    const fixed = [];   // 학교지정 과목
    const groups = [];  // 선택 묶음
    const reqByGroup = {}; // 교과군 → {required, credits}
    let curGubun = '', curGroup = '', curSel = null;
    let creativeCredits = 18, notes = '';
    const semesterTotals = {};

    for (let r = H + 1; r <= range.e.r; r++) {
      const a = clean(mergedValue(ws, r, col.gubun, XLSX));
      if (/소계/.test(a)) {
        semCols.forEach((sc) => { semesterTotals[semKey(sc)] = { subjects: Number(cellValue(ws, r, sc.c, XLSX)) || null }; });
        continue;
      }
      if (/창의적/.test(a)) {
        const v = Number(cellValue(ws, r, col.credits, XLSX));
        if (v) creativeCredits = v;
        continue;
      }
      if (/유의사항/.test(a)) { notes = String(cellValue(ws, r, col.gubun, XLSX) || '').replace(/^※\s*유의사항\s*/, '').trim(); continue; }
      if (/학기|학년별|과목 수/.test(a) && !/선택|지정/.test(a)) continue;

      const subject = clean(cellValue(ws, r, col.subject, XLSX));
      if (a) {
        if (norm(a) !== norm(curGubun)) { curGubun = a; curSel = null; }
      }
      const gRaw = mergedValue(ws, r, col.group, XLSX);
      if (gRaw) curGroup = normSubjectGroup(gRaw);
      if (!subject) continue;

      const credits = Number(cellValue(ws, r, col.credits, XLSX)) || Number(col.base != null ? cellValue(ws, r, col.base, XLSX) : 0) || 0;
      const type = col.type != null ? clean(cellValue(ws, r, col.type, XLSX)) : '';
      const note = col.note != null ? clean(cellValue(ws, r, col.note, XLSX)) : '';
      const openType = col.openType != null ? clean(cellValue(ws, r, col.openType, XLSX)) : '';

      // 교과군 필수 이수학점(블록 첫 행에만 있음)
      if (col.required != null) {
        const req = cellValue(ws, r, col.required, XLSX);
        if (req !== null && req !== '' && !isNaN(Number(req)) && !/선택/.test(curGubun)) {
          reqByGroup[curGroup] = reqByGroup[curGroup] || { required: 0 };
          reqByGroup[curGroup].required += Number(req);
        }
      }

      const subj = { name: subject, group: curGroup, type, credits };
      if (note) subj.note = note;
      if (openType) subj.openType = openType;

      const isSelect = /선택/.test(curGubun);
      if (!isSelect) {
        const sems = [], alt = [];
        semCols.forEach((sc) => {
          const v = cellValue(ws, r, sc.c, XLSX);
          if (v === null || v === '') return;
          const s = String(v).trim();
          if (!s) return; // 공백만 있는 칸은 빈칸
          if (/^\[\s*\d+\s*\]$/.test(s)) alt.push(semKey(sc));
          else if (!isNaN(Number(s))) sems.push(semKey(sc));
        });
        subj.semesters = sems;
        if (alt.length) subj.altSemesters = alt;
        fixed.push(subj);
      } else {
        // 택N 표시가 있으면 새 묶음
        let marker = null;
        semCols.forEach((sc) => {
          const v = cellValue(ws, r, sc.c, XLSX);
          const m = v != null && String(v).replace(/\s+/g, '').match(/^(\d+)\(택(\d+)\)$/);
          if (m) marker = { sc, total: +m[1], pick: +m[2] };
        });
        if (marker) {
          curSel = {
            id: 'g' + (groups.length + 1),
            label: clean(curGubun).replace(/\s+/g, ''),
            semester: semKey(marker.sc),
            grade: marker.sc.grade,
            pick: marker.pick,
            totalCredits: marker.total,
            options: [],
          };
          groups.push(curSel);
        }
        if (!curSel) { warnings.push('선택 묶음 표시(택N) 없이 나온 과목: ' + subject + ' (' + (r + 1) + '행)'); continue; }
        curSel.options.push(subj);
      }
    }

    // 검증용 요약
    const fixedTotal = fixed.reduce((s, x) => s + x.credits, 0);
    const selTotal = groups.reduce((s, g) => s + g.totalCredits, 0);
    groups.forEach((g) => {
      const uniq = new Set(g.options.map((o) => o.credits));
      if (uniq.size === 1 && [...uniq][0] * g.pick !== g.totalCredits) {
        warnings.push(g.semester + ' 묶음: 택' + g.pick + ' × ' + [...uniq][0] + '학점 ≠ ' + g.totalCredits + '학점');
      }
    });

    return {
      version: 1,
      school: schoolName,
      year: +(((subtitle || '') + (title || '')).match(/(20\d\d)학년도/) || [])[1] || 0,
      title,
      subtitle,
      sourceSheet: found.name,
      creativeCredits,
      fixed,
      groups,
      requiredByGroup: reqByGroup,
      notes,
      summary: { fixedCredits: fixedTotal, selectCredits: selTotal, subjectCredits: fixedTotal + selTotal, totalCredits: fixedTotal + selTotal + creativeCredits },
      warnings,
    };
  }

  return { parse, normSubjectGroup };
});
