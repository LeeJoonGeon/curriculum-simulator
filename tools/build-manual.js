#!/usr/bin/env node
// 수기 전사 텍스트(tools/manual/*.txt) → site/data/<id>.json
// 사용법: node tools/build-manual.js <txt> <id> <학교이름> <입학년도> <지역> [출처]
const fs = require('fs'), path = require('path');
const [file, id, name, year, region, source] = process.argv.slice(2);
const fixed = [], groups = [], req = {}, notes = [], rules = [];
// 과목명 띄어쓰기를 선택 과목 안내서(guide.json) 표기로 맞추고, 교과군 이름을 앱 기준으로 맞춘다
const guide = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'site', 'data', 'guide.json'), 'utf8')).subjects;
const renamed = new Set(), rawReq = {}, missingType = new Set();
// 기준 표기: 이미 입력된 다른 학교 데이터에서 가장 많이 쓴 표기, 없으면 안내서 표기
const freq = {}, tfreq = {};
const typeOf = (n, t) => { const k = n.replace(/[∙•・･]/g, '·').replace(/\s/g, ''); if (guide[k] && guide[k].type) return guide[k].type; // 2022 개정 과목 유형은 전국 공통 → 안내서 표기 우선
  if (t) return t; if (tfreq[k]) return Object.entries(tfreq[k]).sort((a, b) => b[1] - a[1])[0][0]; missingType.add(n); return ''; };
fs.readdirSync(path.join(__dirname, '..', 'site', 'data')).filter((f) => f.endsWith('.json') && !/^(guide|majors|config|schools)\.json$/.test(f) && f !== id + '.json').forEach((f) => {
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'site', 'data', f), 'utf8'));
  [...(d.fixed || []), ...(d.groups || []).flatMap((g) => g.options)].forEach((o) => { const k = o.name.replace(/\s/g, ''); (freq[k] = freq[k] || {})[o.name] = (freq[k][o.name] || 0) + 1; if (o.type) (tfreq[k] = tfreq[k] || {})[o.type] = (tfreq[k][o.type] || 0) + 1; });
});
const canon = (n) => { n = n.replace(/[∙•・･]/g, '·'); const k = n.replace(/\s/g, ''); let c = null; if (freq[k]) c = Object.entries(freq[k]).sort((a, b) => b[1] - a[1])[0][0]; else if (guide[k]) c = guide[k].name; if (c && c !== n) { renamed.add(n + '→' + c); return c; } return n; };
const grp = (g) => (g === '한국사' ? '사회' : g);
const reqGroup = (g) => (g === '한국사' ? '사회' : g === '기술·가정/정보' || g === '생활·교양' ? '교양' : g);
let cur = null, creative = 18, creativeBySem = null;
for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
  const line = raw.trim(); if (!line || line.startsWith('#')) continue;
  const f = line.split('|');
  if (f[0] === 'F') { const s = { name: canon(f[3]), group: grp(f[1]), type: typeOf(f[3], f[2]), credits: +f[4], semesters: f[5] ? f[5].split(',') : [] }; if (f[6]) s.altSemesters = f[6].split(','); if (f[7]) s.note = f[7]; fixed.push(s); }
  else if (f[0] === 'G') { const [g, sm] = f[1].split('-'); cur = { id: 'g' + (groups.length + 1), label: g + '학년선택', semester: f[1], grade: +g, pick: +f[2], totalCredits: +String(f[3]).split('~')[0], options: [] }; if (String(f[3]).includes('~')) cur.totalMax = +f[3].split('~')[1]; groups.push(cur); }
  else if (f[0] === 'S') { const s = { name: canon(f[3]), group: grp(f[1]), type: typeOf(f[3], f[2]), credits: +f[4] }; if (f[5]) s.note = f[5]; cur.options.push(s); }
  else if (f[0] === 'R') rawReq[f[1]] = +f[2];
  else if (f[0] === 'C') { creativeBySem = f[1].split(',').map(Number); creative = creativeBySem.reduce((a, b) => a + b, 0); }
  else if (f[0] === 'X') { const r = { type: f[1], label: f[2], groups: f[3].split(','), n: +f[5], msg: f[6] || '' }; if (f[4]) r.sems = f[4].split(','); rules.push(r); } // X|maxCount|라벨|교과군,..|학기,..|N|설명
  else if (f[0] === 'N') notes.push(f.slice(1).join('|'));
}
// 한국사 필수 학점은 사회에 더하고, 생활·교양 필수는 '교양' 키로 둔다
Object.keys(rawReq).forEach((g) => { const k = reqGroup(g); req[k] = { required: ((req[k] && req[k].required) || 0) + rawReq[g] }; });
const fixedCredits = fixed.reduce((a, s) => a + s.credits, 0), selectCredits = groups.reduce((a, g) => a + g.totalCredits, 0), selectMax = groups.reduce((a, g) => a + (g.totalMax || g.totalCredits), 0);
const warnings = [];
groups.forEach((g) => { if (!g.totalMax && g.options.some((o) => o.credits * g.pick !== g.totalCredits)) warnings.push(g.semester + ' 묶음 학점 불일치'); });
const sem = {}; fixed.forEach((s) => s.semesters.forEach((k) => (sem[k] = (sem[k] || 0) + s.credits))); const semMax = { ...sem }; groups.forEach((g) => { sem[g.semester] = (sem[g.semester] || 0) + g.totalCredits; semMax[g.semester] = (semMax[g.semester] || 0) + (g.totalMax || g.totalCredits); }); Object.keys(sem).forEach((k) => { if (semMax[k] !== sem[k]) sem[k] += '~' + semMax[k]; });
const data = { version: 1, id, school: name, year: +year, region, title: name + ' 교육과정 편제표', subtitle: year + '학년도 입학생', source: source || '', creativeCredits: creative, ...(creativeBySem ? { creativeBySem } : {}), fixed, groups, requiredByGroup: req, ...(rules.length ? { rules } : {}), notes: notes.join('\n'),
  summary: { fixedCredits, selectCredits, subjectCredits: fixedCredits + selectCredits, totalCredits: fixedCredits + selectCredits + creative, ...(selectMax !== selectCredits ? { totalLabel: (fixedCredits + selectCredits + creative) + '~' + (fixedCredits + selectMax + creative) } : {}) }, warnings: [], updated: new Date().toISOString().slice(0, 10) };
const dir = path.join(__dirname, '..', 'site', 'data');
fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify(data, null, 1));
const lf = path.join(dir, 'schools.json'); const list = JSON.parse(fs.readFileSync(lf, 'utf8'));
const e = { id, name, year: +year, region, subtitle: data.subtitle, updated: data.updated }; const i = list.findIndex((x) => x.id === id); if (i >= 0) list[i] = e; else list.push(e);
fs.writeFileSync(lf, JSON.stringify(list, null, 1));
if (missingType.size) console.log('과목 유형 모름: ' + [...missingType].join(', '));
if (renamed.size) console.log('과목명 정리: ' + [...renamed].join(', '));
console.log(JSON.stringify({ fixed: fixed.length, groups: groups.map((g) => g.semester + ' 택' + g.pick + '/' + g.options.length), summary: data.summary, semesters: sem, warnings }, null, 0));
