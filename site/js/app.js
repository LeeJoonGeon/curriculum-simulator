/* 고교 선택과목 시뮬레이터 */
(function () {
  'use strict';

  const SEMS = ['1-1', '1-2', '2-1', '2-2', '3-1', '3-2'];
  const SEM_LABEL = (k) => k.replace(/^(\d)-(\d)$/, '$1학년 $2학기');
  const GROUP_ORDER = ['국어', '수학', '영어', '사회', '과학', '체육', '예술', '기술·가정/정보', '제2외국어/한문', '교양'];
  const BASIC = ['국어', '수학', '영어'];
  const LIFE = ['기술·가정/정보', '제2외국어/한문', '교양'];
  const BASIC_MAX = 81;
  const key = (s) => String(s).replace(/\s+/g, '');
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let schools = [];
  let fillYears = () => {};
  let data = null;      // 현재 학교 데이터
  let picks = {};       // groupId → Set(index)
  let hints = {};
  let guide = { subjects: {} }; // 과목 설명 PDF
  const guideOf = (name) => guide.subjects[key(name)];
  const infoLink = (name) => guideOf(name) ? `<button type="button" class="info" data-info="${esc(name)}" aria-label="${esc(name)} 과목 설명">ⓘ</button>` : '';

  // ---------- 데이터 로드 ----------
  async function init() {
    bindTabs();
    $('#btnReset').onclick = () => { if (data && confirmReset()) { Object.keys(picks).forEach((g) => (picks[g] = new Set())); save(); renderAll(); } };
    $('#btnShare').onclick = share;
    $('#btnPlan').onclick = () => showTab('plan');
    $('#fileInput').addEventListener('change', onUpload);
    try { hints = await (await fetch('data/hints.json')).json(); } catch (e) { hints = {}; }
    try { schools = await (await fetch('data/schools.json')).json(); } catch (e) { schools = []; }
    try { guide = await (await fetch('data/guide.json')).json(); } catch (e) { guide = { subjects: {} }; }
    try { config = await (await fetch('data/config.json')).json(); } catch (e) {}
    bindReport();
    const local = loadLocalSchool();
    const h = parseHash();
    const all = () => schools.concat(loadLocalSchool() ? [{ id: 'local', name: loadLocalSchool().school + ' (내가 올린 파일)', year: loadLocalSchool().year || 0 }] : []);
    const first = (h && all().some((s) => s.id === h.s) && h.s) || (schools[0] && schools[0].id) || (local && 'local');
    if (!first) { $('#groups').innerHTML = '<div class="card">등록된 학교가 없습니다.</div>'; return; }
    const ysel = $('#yearSelect'), sel = $('#schoolSelect');
    fillYears = (yearWanted) => {
      const years = [...new Set(all().map((s) => s.year).filter(Boolean))].sort((a, b) => b - a);
      ysel.innerHTML = years.map((y) => `<option value="${y}">${y}학년도 입학생</option>`).join('');
      if (yearWanted) ysel.value = String(yearWanted);
      fillSchools();
    };
    const fillSchools = () => {
      const y = +ysel.value;
      sel.innerHTML = all().filter((s) => !y || s.year === y || (s.id === 'local' && !s.year)).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
        .map((s) => `<option value="${esc(s.id)}">${esc(s.name)}${s.region && s.id !== 'local' ? ' · ' + esc(s.region.replace(/^서울\s*/, '')) : ''}</option>`).join('');
    };
    ysel.addEventListener('change', () => { fillSchools(); if (sel.value) loadSchool(sel.value); });
    sel.addEventListener('change', () => loadSchool(sel.value));
    fillYears((all().find((s) => s.id === first) || {}).year);
    sel.value = first;
    await loadSchool(first, h && h.s === first ? h.p : null);

  }

  function confirmReset() {
    const n = Object.values(picks).reduce((s, x) => s + x.size, 0);
    if (!n) return true;
    const b = $('#btnReset');
    if (b.dataset.armed) { delete b.dataset.armed; b.textContent = '초기화'; return true; }
    b.dataset.armed = '1'; b.textContent = '한 번 더 누르면 초기화';
    setTimeout(() => { delete b.dataset.armed; b.textContent = '초기화'; }, 3000);
    return false;
  }

  async function loadSchool(id, encodedPicks) {
    if (id === 'local') data = loadLocalSchool();
    else data = await (await fetch('data/' + id + '.json')).json();
    data.id = id;
    picks = {};
    data.groups.forEach((g) => (picks[g.id] = new Set()));
    if (encodedPicks) decodePicks(encodedPicks);
    else restore();
    const banner = $('#schoolBanner');
    if (id === 'local') { banner.hidden = false; banner.textContent = '내가 올린 배당표로 보는 중입니다. 이 학교는 링크 공유가 되지 않고, 이 기기에서만 보입니다.'; }
    else if (data.warnings && data.warnings.length) { banner.hidden = false; banner.textContent = '배당표 변환 참고: ' + data.warnings.join(' / '); }
    else banner.hidden = true;
    document.title = data.school + ' 선택과목 시뮬레이터';
    $('#subTitle').textContent = (data.year ? data.year + '학년도 입학생 · ' : '') + '2022 개정 교육과정';
    renderAll();
  }

  // ---------- 저장 / 공유 ----------
  const storeKey = () => 'sim:picks:' + data.id;
  function save() {
    const o = {}; Object.keys(picks).forEach((g) => (o[g] = [...picks[g]]));
    try { localStorage.setItem(storeKey(), JSON.stringify(o)); } catch (e) {}
    if (data.id !== 'local') history.replaceState(null, '', '#s=' + data.id + '&p=' + encodePicks());
  }
  function restore() {
    try {
      const o = JSON.parse(localStorage.getItem(storeKey()) || '{}');
      Object.keys(o).forEach((g) => { if (picks[g]) o[g].forEach((i) => picks[g].add(i)); });
    } catch (e) {}
  }
  function encodePicks() {
    return data.groups.map((g) => { let m = 0; picks[g.id].forEach((i) => (m += 2 ** i)); return m.toString(36); }).join('.');
  }
  function decodePicks(p) {
    p.split('.').forEach((part, gi) => {
      const g = data.groups[gi]; if (!g) return;
      const m = parseInt(part, 36) || 0;
      g.options.forEach((_, i) => { if (Math.floor(m / 2 ** i) % 2) picks[g.id].add(i); });
    });
  }
  function parseHash() {
    const h = location.hash.replace(/^#/, ''); if (!h) return null;
    const o = {}; h.split('&').forEach((kv) => { const [k, v] = kv.split('='); o[k] = decodeURIComponent(v || ''); });
    return o.s ? o : null;
  }
  async function share() {
    const msg = $('#shareMsg');
    if (!data) return;
    if (data.id === 'local') { msg.hidden = false; msg.textContent = '직접 올린 배당표는 링크 공유가 되지 않습니다.'; return; }
    save();
    const url = location.href;
    try {
      if (navigator.share && /Mobi/.test(navigator.userAgent)) { await navigator.share({ title: document.title, url }); return; }
      await navigator.clipboard.writeText(url);
      msg.textContent = '링크를 복사했어요. 이 링크를 열면 같은 선택이 그대로 보입니다.';
    } catch (e) { msg.textContent = '아래 주소를 복사하세요: ' + url; }
    msg.hidden = false;
  }

  // ---------- 계산 ----------
  function selectedSubjects() {
    const out = [];
    data.fixed.forEach((s) => out.push({ ...s, sem: s.semesters[0] || (s.altSemesters || [])[0], fixed: true }));
    data.groups.forEach((g) => picks[g.id].forEach((i) => out.push({ ...g.options[i], sem: g.semester, fixed: false, gid: g.id })));
    return out;
  }
  function creditsByGroup(list) {
    const m = {}; list.forEach((s) => (m[s.group] = (m[s.group] || 0) + s.credits)); return m;
  }
  function pickedNameMap() { // 과목명 → groupId (선택과목만)
    const m = {};
    data.groups.forEach((g) => picks[g.id].forEach((i) => { (m[key(g.options[i].name)] = m[key(g.options[i].name)] || []).push(g.id); }));
    return m;
  }

  function evaluate() {
    const list = selectedSubjects();
    const byG = creditsByGroup(list);
    const checks = [];
    let allPicked = true;
    data.groups.forEach((g) => {
      const n = picks[g.id].size;
      if (n !== g.pick) allPicked = false;
      if (n > g.pick) checks.push({ s: 'bad', t: `${SEM_LABEL(g.semester)}: ${g.pick}과목만 고를 수 있어요 (지금 ${n}과목)` });
    });
    const pending = data.groups.filter((g) => picks[g.id].size < g.pick);
    if (pending.length) checks.push({ s: 'warn', t: '아직 다 고르지 않은 학기: ' + pending.map((g) => `${SEM_LABEL(g.semester)} ${picks[g.id].size}/${g.pick}`).join(', ') });
    else if (allPicked) checks.push({ s: 'ok', t: '모든 학기 묶음에서 정해진 개수를 골랐어요' });

    // 중복
    const nm = pickedNameMap();
    const fixedNames = new Set(data.fixed.map((s) => key(s.name)));
    const dups = Object.keys(nm).filter((k) => nm[k].length > 1 || fixedNames.has(k));
    if (dups.length) checks.push({ s: 'bad', t: '같은 과목을 두 번 골랐어요: ' + dups.map((k) => list.find((x) => key(x.name) === k).name).join(', ') });

    // 기초 81
    const basic = BASIC.reduce((s, g) => s + (byG[g] || 0), 0);
    const subjAll = list.reduce((s, x) => s + x.credits, 0);
    const basicMax = BASIC_MAX + Math.floor(Math.max(0, subjAll - 174) / 2); // 174 초과 이수 시 초과분의 50%까지 허용
    checks.push(basic <= basicMax
      ? { s: 'ok', t: `기초 교과(국·수·영) ${basic}학점 (최대 ${basicMax})` }
      : { s: 'bad', t: `기초 교과(국·수·영) ${basic}학점: ${basicMax}학점을 넘었어요. 국·수·영 선택과목을 ${Math.ceil((basic - basicMax) / 3)}개 줄여 주세요` });

    // 학점 범위가 있는 묶음 (예: 택5, 16~18학점)
    data.groups.filter((g) => g.totalMax && picks[g.id].size === g.pick).forEach((g) => {
      const sum = [...picks[g.id]].reduce((a, i) => a + g.options[i].credits, 0);
      if (sum < g.totalCredits || sum > g.totalMax) checks.push({ s: 'bad', t: `${SEM_LABEL(g.semester)}: 고른 과목 합계 ${sum}학점, ${g.totalCredits}~${g.totalMax}학점이 되게 골라 주세요` });
    });

    // 생활·교양 16
    const lifeNeed = (data.requiredByGroup['교양'] && data.requiredByGroup['교양'].required) || 16;
    const life = LIFE.reduce((s, g) => s + (byG[g] || 0), 0);
    checks.push(life >= lifeNeed
      ? { s: 'ok', t: `기술·가정/정보·제2외국어/한문·교양 ${life}학점 (최소 ${lifeNeed})` }
      : { s: allPicked ? 'bad' : 'warn', t: `기술·가정/정보·제2외국어/한문·교양 ${life}학점: ${lifeNeed}학점 이상 필요 (이 교과 선택과목 ${Math.ceil((lifeNeed - life) / 3)}개 더)` });

    // 교과군별 필수
    const short = [];
    Object.keys(data.requiredByGroup).forEach((g) => {
      if (g === '교양') return;
      const need = data.requiredByGroup[g].required;
      if ((byG[g] || 0) < need) short.push(`${g} ${byG[g] || 0}/${need}`);
    });
    checks.push(short.length ? { s: allPicked ? 'bad' : 'warn', t: '필수 이수 학점 부족: ' + short.join(', ') } : { s: 'ok', t: '교과(군)별 필수 이수 학점 충족' });

    const subjectCredits = list.reduce((s, x) => s + x.credits, 0);
    const total = subjectCredits + data.creativeCredits;
    const target = data.summary.totalLabel || data.summary.totalCredits;

    // 계열 순서 힌트 (참고)
    const soft = [];
    const semIdx = (k) => SEMS.indexOf(k);
    const taken = {}; list.forEach((s) => { const k = key(s.name); const i = semIdx(s.sem); if (!(k in taken) || i < taken[k]) taken[k] = i; });
    list.filter((s) => !s.fixed).forEach((s) => {
      const pre = hints[s.name] || hints[Object.keys(hints).find((h) => key(h) === key(s.name))];
      if (!pre) return;
      const ok = pre.some((p) => key(p) in taken && taken[key(p)] < semIdx(s.sem));
      if (!ok) soft.push(`${s.name}: ${pre.join(' 또는 ')}을(를) 먼저 들으면 좋아요`);
    });

    const errors = checks.filter((c) => c.s === 'bad').length;
    return { list, byG, checks, soft, total, target, subjectCredits, allPicked, errors, nm, fixedNames };
  }

  // ---------- 렌더 ----------
  function renderAll() { const ev = evaluate(); renderGroups(ev); renderSide(ev); renderPlan(ev); renderFull(ev); }

  function sortByGroup(items) {
    return items.slice().sort((a, b) => (GROUP_ORDER.indexOf(a.o.group) - GROUP_ORDER.indexOf(b.o.group)) || a.i - b.i);
  }

  function renderGroups(ev) {
    const box = $('#groups');
    let html = '';
    // 학교지정 요약
    const fixedBySem = {};
    data.fixed.forEach((s) => { const k = s.semesters[0] || (s.altSemesters || [])[0]; (fixedBySem[k] = fixedBySem[k] || []).push(s); });
    html += `<div class="card"><div class="group-head"><h3>학교지정 과목</h3><span class="muted small">모두 함께 듣는 과목 ${data.fixed.length}개 · ${data.summary.fixedCredits}학점</span></div>
      <details><summary class="small muted">학기별로 펼쳐 보기</summary>${SEMS.map((k) => fixedBySem[k] ? `<div class="subj-block"><div class="gname">${SEM_LABEL(k)}</div><div class="fixed-list">${fixedBySem[k].map((s) => `<span>${esc(s.name)} ${s.credits}${infoLink(s.name)}${s.altSemesters ? ' <em class="muted">(교차)</em>' : ''}</span>`).join('')}</div></div>` : '').join('')}</details></div>`;

    data.groups.forEach((g) => {
      const n = picks[g.id].size;
      const cls = n === g.pick ? 'done' : n > g.pick ? 'over' : '';
      const cr = [...new Set(g.options.map((o) => o.credits))].sort((a, b) => a - b); const each = cr.length > 1 ? cr[0] + '~' + cr[cr.length - 1] : cr[0] || '';
      html += `<div class="card" id="card-${g.id}"><div class="group-head"><h3>${SEM_LABEL(g.semester)} 선택${data.groups.filter((x) => x.semester === g.semester).length > 1 ? ` <span class="muted small">(${esc(g.options.map((o) => o.group).filter((v, i, s) => s.indexOf(v) === i).length === 1 ? g.options[0].group : '묶음 ' + (data.groups.filter((x) => x.semester === g.semester).indexOf(g) + 1))})</span>` : ''}</h3>
        <span class="count ${cls}">${n} / ${g.pick}과목</span></div>
        <div class="muted small">${g.options.length}과목 중 ${g.pick}과목 선택 · 과목당 ${each}학점 · 합계 ${g.totalCredits}${g.totalMax ? '~' + g.totalMax : ''}학점</div>`;
      const items = sortByGroup(g.options.map((o, i) => ({ o, i })));
      let cur = null;
      items.forEach(({ o, i }) => {
        if (o.group !== cur) { if (cur !== null) html += '</div></div>'; cur = o.group; html += `<div class="subj-block"><div class="gname">${esc(cur)}</div><div class="chips">`; }
        const on = picks[g.id].has(i);
        const k = key(o.name);
        const elsewhere = (ev.nm[k] || []).filter((x) => x !== g.id).length > 0 || ev.fixedNames.has(k);
        const full = !on && n >= g.pick;
        const dis = !on && (elsewhere || full);
        html += `<span class="chip ${on ? 'on' : ''} ${dis ? 'dis' : ''}" role="checkbox" tabindex="0" aria-checked="${on}" data-g="${g.id}" data-i="${i}" title="${elsewhere ? '다른 학기에서 이미 선택한 과목' : ''}">
          ${o.type ? `<span class="tag t-${esc(o.type)}">${esc(o.type)}</span>` : ''}${esc(o.name)}<span class="cr">${o.credits}</span>${elsewhere && !on ? '<span class="dup">선택됨</span>' : ''}${infoLink(o.name)}</span>`;
      });
      if (cur !== null) html += '</div></div>';
      html += '</div>';
    });
    box.innerHTML = html;
    box.querySelectorAll('.chip').forEach((el) => {
      const act = (e) => { if (e && e.target.closest('.info')) return; toggle(el.dataset.g, +el.dataset.i, el.classList.contains('dis')); };
      el.addEventListener('click', act);
      el.addEventListener('keydown', (e) => { if (e.target !== el) return; if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); act(); } });
    });
  }

  function toggle(gid, i, disabled) {
    const s = picks[gid];
    if (s.has(i)) s.delete(i);
    else { if (disabled) return; s.add(i); }
    save();
    const y = window.scrollY;
    renderAll();
    window.scrollTo(0, y);
  }

  function renderSide(ev) {
    const pickedN = Object.values(picks).reduce((s, x) => s + x.size, 0);
    const needN = data.groups.reduce((s, g) => s + g.pick, 0);
    $('#totals').innerHTML = `<div><span class="muted small">총 이수 학점</span><b>${ev.total} / ${ev.target}</b></div>
      <div><span class="muted small">선택한 과목</span><b>${pickedN} / ${needN}</b></div>`;
    $('#checks').innerHTML = ev.checks.map((c) => `<li class="${c.s}">${c.s === 'ok' ? '✓' : c.s === 'bad' ? '✕' : '…'} ${esc(c.t)}</li>`).join('')
      + (ev.allPicked && !ev.errors ? '<li class="ok"><b>졸업 요건을 모두 채운 시간표예요!</b></li>' : '');
    const st = ev.errors ? ['bad', `문제 ${ev.errors}건`] : ev.allPicked ? ['ok', '요건 충족'] : ['warn', '선택 중'];
    $('#mbar').innerHTML = `<span>학점 <b>${ev.total}/${ev.target}</b></span><span>과목 <b>${pickedN}/${needN}</b></span><span class="st ${st[0]}">${st[1]}</span>`;
    $('#mbar').onclick = () => { showTab('select'); };
    $('#hintsBox').innerHTML = ev.soft.length ? `<details class="small"><summary>과목 순서 참고 ${ev.soft.length}건</summary><ul>${ev.soft.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></details>` : '';
  }

  function renderPlan(ev) {
    const perSem = {}; SEMS.forEach((k) => (perSem[k] = []));
    ev.list.forEach((s) => s.sem && perSem[s.sem] && perSem[s.sem].push(s));
    const creOf = (k) => data.creativeBySem ? data.creativeBySem[SEMS.indexOf(k)] : data.creativeCredits / 6;
    const sum = (k) => perSem[k].reduce((a, s) => a + s.credits, 0);
    let h = `<table class="grid"><thead><tr>${SEMS.map((k) => `<th>${SEM_LABEL(k)}</th>`).join('')}</tr></thead><tbody><tr>`;
    h += SEMS.map((k) => `<td style="vertical-align:top"><div class="plan-cell">${perSem[k].sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group)).map((s) => `<span class="${s.fixed ? '' : 'mine'}">${esc(s.name)} <small>${s.credits}</small></span>`).join('')}</div></td>`).join('');
    h += `</tr></tbody><tfoot><tr>${SEMS.map((k) => `<td>교과 ${sum(k)} + 창체 ${creOf(k)} = ${sum(k) + creOf(k)}</td>`).join('')}</tr></tfoot></table>`;
    $('#planTable').innerHTML = `<div style="padding:10px 12px"><b>${esc(data.school)}</b> · 총 ${ev.total}학점 <span class="muted small">(파란색 = 내가 고른 과목)</span></div>` + h;
    const maxG = Math.max(...Object.values(ev.byG), 1);
    $('#groupBars').innerHTML = `<div class="card"><h3>교과(군)별 이수 학점</h3><div class="bars">${GROUP_ORDER.filter((g) => ev.byG[g]).map((g) => {
      const req = g === '교양' ? null : (data.requiredByGroup[g] || {}).required;
      return `<span>${esc(g)}</span><div class="bar"><i style="width:${(ev.byG[g] / maxG) * 100}%"></i></div><span>${ev.byG[g]}${req ? `<span class="muted">/${req}</span>` : ''}</span>`;
    }).join('')}</div></div>`;
  }

  function renderFull(ev) {
    let h = `<table class="grid"><thead><tr><th>구분</th><th>교과(군)</th><th>유형</th><th>과목</th><th>학점</th>${SEMS.map((k) => `<th>${k.replace('-', '-')}</th>`).join('')}</tr></thead><tbody>`;
    data.fixed.forEach((s) => {
      h += `<tr><td>학교지정</td><td>${esc(s.group)}</td><td>${esc(s.type)}</td><td class="l">${esc(s.name)} ${infoLink(s.name)}</td><td>${s.credits}</td>${SEMS.map((k) => `<td>${s.semesters.includes(k) ? s.credits : (s.altSemesters || []).includes(k) ? `[${s.credits}]` : ''}</td>`).join('')}</tr>`;
    });
    data.groups.forEach((g) => {
      g.options.forEach((o, i) => {
        const on = picks[g.id].has(i);
        h += `<tr class="sel ${on ? 'picked' : ''}"><td>${i === 0 ? `${g.grade}학년 선택<br><small>${SEM_LABEL(g.semester)} 택${g.pick}</small>` : ''}</td><td>${esc(o.group)}</td><td>${esc(o.type)}</td><td class="l">${esc(o.name)} ${infoLink(o.name)}${o.note ? ` <small class="muted">${esc(o.note)}</small>` : ''}</td><td>${o.credits}</td>${SEMS.map((k) => `<td>${k === g.semester ? (on ? '✔' : '○') : ''}</td>`).join('')}</tr>`;
      });
    });
    h += `</tbody><tfoot><tr><td colspan="5">교과 ${data.summary.subjectCredits} + 창체 ${data.creativeCredits}</td><td colspan="6">총 ${data.summary.totalLabel || data.summary.totalCredits}학점</td></tr></tfoot></table>`;
    $('#fullTable').innerHTML = h;
    $('#schoolNotes').innerHTML = `<h3>학교 유의사항</h3>${data.notes ? `<div class="notes">${esc(data.notes)}</div>` : '<p class="muted">배당표에 적힌 유의사항이 없습니다.</p>'}${data.source ? `<p class="muted small">자료 출처: ${esc(data.source)}</p>` : ''}<p class="muted small">[n]은 교차 수강(반별로 학기를 바꿔 수강), ○는 선택 가능, ✔는 내가 고른 과목입니다.</p>`;
  }

  // ---------- 과목 설명 ----------
  function openInfo(name) {
    const g = guideOf(name); if (!g) return;
    const d = $('#infoDlg');
    d.querySelector('.ib').innerHTML = `<div class="ih"><div><span class="tag t-${esc(g.type)}">${esc(g.type)}</span> <span class="muted small">${esc(g.group)}</span></div>
      <h3>${esc(name)}</h3>${g.aliasOf ? `<p class="muted small">「${esc(g.aliasOf)}」 과목 설명을 보여드려요.</p>` : ''}</div>
      ${g.oneLine ? `<p class="one">${esc(g.oneLine)}</p>` : ''}
      ${g.keywords ? `<p class="kw">${g.keywords.split(/\s+/).filter(Boolean).map((k) => `<span>${esc(k)}</span>`).join('')}</p>` : ''}
      <dl>${g.credits ? `<dt>편성 학점</dt><dd>${esc(g.credits)}</dd>` : ''}${g.eval ? `<dt>평가</dt><dd>${esc(g.eval)}</dd>` : ''}</dl>
      ${g.recommend && g.recommend.length ? `<h4>이런 학생에게 추천해요</h4><ul>${g.recommend.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
      <p class="muted small src">출처: ${esc(guide.source)}${g.page ? `, ${g.page}쪽` : ''}</p>`;
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.info');
    if (b) { e.preventDefault(); e.stopPropagation(); openInfo(b.dataset.info); return; }
    const d = $('#infoDlg');
    if (e.target === d || e.target.closest('.iclose')) d.close();
  }, true);

  // ---------- 오류 제보 ----------
  let config = { contactEmail: '' };
  function reportBody() {
    return `[종류] ${$('#rpType').value}\n[학교] ${data ? data.school : ''} (${data && data.year ? data.year + '학년도 입학생' : ''})\n[내용]\n${$('#rpText').value}\n\n[페이지] ${location.href}\n[기기] ${navigator.userAgent}`;
  }
  function openReport() {
    const mail = config.contactEmail;
    $('#rpAddr').innerHTML = mail ? `받는 곳: <b>${esc(mail)}</b> (메일 앱이 열리지 않으면 주소로 직접 보내 주세요)` : '제보 받을 메일 주소를 준비 중입니다. 내용을 복사해 두세요.';
    $('#rpSend').hidden = !mail;
    $('#reportDlg').showModal();
  }
  function bindReport() {
    $('#btnReport').onclick = openReport;
    $('#footReport').onclick = (e) => { e.preventDefault(); openReport(); };
    $('#rpSend').onclick = (e) => {
      e.currentTarget.href = 'mailto:' + config.contactEmail + '?subject=' + encodeURIComponent('[선택과목 시뮬레이터 오류 제보] ' + (data ? data.school : '')) + '&body=' + encodeURIComponent(reportBody());
    };
    $('#rpCopy').onclick = async () => { try { await navigator.clipboard.writeText(reportBody()); $('#rpCopy').textContent = '복사했어요'; } catch (e) { $('#rpCopy').textContent = '복사 실패'; } setTimeout(() => ($('#rpCopy').textContent = '내용 복사'), 2000); };
    $('#reportDlg').addEventListener('click', (e) => { if (e.target.id === 'reportDlg' || e.target.closest('.iclose')) $('#reportDlg').close(); });
    if (config.contactEmail) $('#footMail').innerHTML = ` 연락처: <a href="mailto:${esc(config.contactEmail)}">${esc(config.contactEmail)}</a>`;
  }

  // ---------- 탭 ----------
  function bindTabs() { document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab))); }
  function showTab(t) {
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('on', s.id === 'tab-' + t));
    window.scrollTo(0, 0);
  }

  // ---------- 업로드 ----------
  function loadLocalSchool() { try { return JSON.parse(localStorage.getItem('sim:localdata') || 'null'); } catch (e) { return null; } }
  function onUpload(e) {
    const f = e.target.files[0]; if (!f) return;
    const log = $('#uploadLog'); log.hidden = false; log.textContent = '읽는 중…';
    const rd = new FileReader();
    rd.onload = async () => {
      try {
        const wb = XLSX.read(new Uint8Array(rd.result), { type: 'array' });
        const d = CurriculumParser.parse(wb, XLSX);
        d.id = 'local';
        localStorage.setItem('sim:localdata', JSON.stringify(d));
        log.textContent = `✓ ${d.school}\n시트: ${d.sourceSheet}\n학교지정 ${d.fixed.length}과목 (${d.summary.fixedCredits}학점)\n선택 묶음: ${d.groups.map((g) => `${SEM_LABEL(g.semester)} 택${g.pick}/${g.options.length}`).join(', ')}\n총 ${d.summary.totalCredits}학점` + (d.warnings.length ? '\n\n주의:\n- ' + d.warnings.join('\n- ') : '');
        fillYears(d.year);
        $('#schoolSelect').value = 'local';
        try { localStorage.removeItem('sim:picks:local'); } catch (er) {}
        await loadSchool('local');
        showTab('select');
      } catch (err) { log.textContent = '✕ 변환하지 못했습니다: ' + err.message + '\n서울시교육청 표준 학점 배당표 양식인지 확인해 주세요.'; }
    };
    rd.readAsArrayBuffer(f);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
