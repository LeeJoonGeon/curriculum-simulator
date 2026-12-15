#!/usr/bin/env node
// 사용법: node tools/build-school.js <배당표.xlsx> <학교id> [학교이름] [입학년도] [지역]
// → site/data/<학교id>.json 생성, site/data/schools.json 목록 갱신
const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const { parse } = require('../site/js/parser.js');

const [file, id, name, yearArg, region] = process.argv.slice(2);
if (!file || !id) { console.error('usage: build-school.js <xlsx> <id> [name]'); process.exit(1); }

const wb = XLSX.readFile(file, { cellFormula: false });
const data = parse(wb, XLSX, { schoolName: name });
data.id = id;
data.year = +(yearArg || ((data.subtitle + data.title).match(/(20\d\d)학년도/) || [])[1] || 0);
if (region) data.region = region;
data.updated = new Date().toISOString().slice(0, 10);

const dataDir = path.join(__dirname, '..', 'site', 'data');
fs.writeFileSync(path.join(dataDir, id + '.json'), JSON.stringify(data, null, 1));

const listFile = path.join(dataDir, 'schools.json');
const list = fs.existsSync(listFile) ? JSON.parse(fs.readFileSync(listFile, 'utf8')) : [];
const entry = { id, name: data.school, year: data.year, region: data.region || '', subtitle: data.subtitle, updated: data.updated };
const i = list.findIndex((s) => s.id === id);
if (i >= 0) list[i] = entry; else list.push(entry);
fs.writeFileSync(listFile, JSON.stringify(list, null, 1));

console.log(JSON.stringify({ school: data.school, sheet: data.sourceSheet, fixed: data.fixed.length, groups: data.groups.map((g) => g.semester + ' 택' + g.pick + '/' + g.options.length), summary: data.summary, required: data.requiredByGroup, warnings: data.warnings }, null, 1));
