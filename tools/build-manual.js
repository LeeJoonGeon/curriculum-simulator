#!/usr/bin/env node
// 수기 전사 텍스트(tools/manual/*.txt) → site/data/<id>.json
// 사용법: node tools/build-manual.js <txt> <id> <학교이름> <입학년도> <지역> [출처]
const fs = require('fs'), path = require('path');
const [file, id, name, year, region, source] = process.argv.slice(2);
const fixed = [], groups = [], req = {}, notes = [], rules = [];
let cur = null, creative = 18, creativeBySem = null;
for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
  const line = raw.trim(); if (!line || line.startsWith('#')) continue;
  const f = line.split('|');
  if (f[0] === 'F') { const s = { name: f[4 - 1], group: f[1], type: f[2], credits: +f[4], semesters: f[5] ? f[5].split(',') : [] }; if (f[6]) s.altSemesters = f[6].split(','); if (f[7]) s.note = f[7]; fixed.push(s); }
  else if (f[0] === 'G') { const [g, sm] = f[1].split('-'); cur = { id: 'g' + (groups.length + 1), label: g + '학년선택', semester: f[1], grade: +g, pick: +f[2], totalCredits: +String(f[3]).split('~')[0], options: [] }; if (String(f[3]).includes('~')) cur.totalMax = +f[3].split('~')[1]; groups.push(cur); }
  else if (f[0] === 'S') { const s = { name: f[3], group: f[1], type: f[2], credits: +f[4] }; if (f[5]) s.note = f[5]; cur.options.push(s); }
  else if (f[0] === 'R') req[f[1]] = { required: +f[2] };
  else if (f[0] === 'C') { creativeBySem = f[1].split(',').map(Number); creative = creativeBySem.reduce((a, b) => a + b, 0); }
  else if (f[0] === 'X') { const r = { type: f[1], label: f[2], groups: f[3].split(','), n: +f[5], msg: f[6] || '' }; if (f[4]) r.sems = f[4].split(','); rules.push(r); } // X|maxCount|라벨|교과군,..|학기,..|N|설명
  else if (f[0] === 'N') notes.push(f.slice(1).join('|'));
}
const fixedCredits = fixed.reduce((a, s) => a + s.credits, 0), selectCredits = groups.reduce((a, g) => a + g.totalCredits, 0), selectMax = groups.reduce((a, g) => a + (g.totalMax || g.totalCredits), 0);
const warnings = [];
groups.forEach((g) => { if (!g.totalMax && g.options.some((o) => o.credits * g.pick !== g.totalCredits)) warnings.push(g.semester + ' 묶음 학점 불일치'); });
const sem = {}; fixed.forEach((s) => s.semesters.forEach((k) => (sem[k] = (sem[k] || 0) + s.credits))); groups.forEach((g) => (sem[g.semester] = (sem[g.semester] || 0) + g.totalCredits)); groups.forEach((g) => { if (g.totalMax) sem[g.semester] += '~' + (sem[g.semester] - g.totalCredits + g.totalMax); });
const data = { version: 1, id, school: name, year: +year, region, title: name + ' 교육과정 편제표', subtitle: year + '학년도 입학생', source: source || '', creativeCredits: creative, ...(creativeBySem ? { creativeBySem } : {}), fixed, groups, requiredByGroup: req, ...(rules.length ? { rules } : {}), notes: notes.join('\n'),
  summary: { fixedCredits, selectCredits, subjectCredits: fixedCredits + selectCredits, totalCredits: fixedCredits + selectCredits + creative, ...(selectMax !== selectCredits ? { totalLabel: (fixedCredits + selectCredits + creative) + '~' + (fixedCredits + selectMax + creative) } : {}) }, warnings: [], updated: new Date().toISOString().slice(0, 10) };
const dir = path.join(__dirname, '..', 'site', 'data');
fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify(data, null, 1));
const lf = path.join(dir, 'schools.json'); const list = JSON.parse(fs.readFileSync(lf, 'utf8'));
const e = { id, name, year: +year, region, subtitle: data.subtitle, updated: data.updated }; const i = list.findIndex((x) => x.id === id); if (i >= 0) list[i] = e; else list.push(e);
fs.writeFileSync(lf, JSON.stringify(list, null, 1));
console.log(JSON.stringify({ fixed: fixed.length, groups: groups.map((g) => g.semester + ' 택' + g.pick + '/' + g.options.length), summary: data.summary, semesters: sem, warnings }, null, 0));
