/* 학교알리미 공시 파일 읽기 도우미 (관리자용). 학교알리미 학교 페이지에서 script 태그로 불러 사용 */
(function () {
  const BASE = 'https://leejoongeon.github.io/curriculum-simulator/';
  const ld = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const SI = window.SI = {};
  SI.open = async () => { const a = [...document.querySelectorAll('a')].find((x) => /학교교육과정 편성/.test(x.textContent)); if (a) a.click(); await sleep(2500); return SI.files(); };
  SI.files = () => [...document.querySelectorAll('[onclick*="getEiFile"]')].map((a) => { const m = a.getAttribute('onclick').match(/getEiFile(\w*)\('?(\d+)'?\)/); return { fn: 'getEiFile' + m[1], idx: m[2], name: a.textContent.trim() }; });
  SI.fetch = async (idx) => {
    const f = SI.files().find((x) => x.idx === String(idx)); let cap = null; const orig = HTMLFormElement.prototype.submit;
    HTMLFormElement.prototype.submit = function () { cap = this; };
    try { window[f.fn](String(idx)); } finally { HTMLFormElement.prototype.submit = orig; }
    const r = await fetch(cap.action, { method: 'POST', body: new URLSearchParams(new FormData(cap)) });
    return new Uint8Array(await r.arrayBuffer());
  };
  // ---- xlsx (표준 배당표) ----
  SI.lines = (d) => { const L = []; d.fixed.forEach((s) => L.push(['F', s.group, s.type, s.name, s.credits, s.semesters.join(','), (s.altSemesters || []).join(','), s.note || ''].join('|'))); d.groups.forEach((g) => { L.push(['G', g.semester, g.pick, g.totalCredits].join('|')); g.options.forEach((o) => L.push(['S', o.group, o.type, o.name, o.credits, o.note || ''].join('|'))); }); Object.keys(d.requiredByGroup).forEach((k) => L.push('R|' + k + '|' + d.requiredByGroup[k].required)); return L; };
  SI.xlsx = async (idx, sheetRe) => {
    if (!window.XLSX) await ld(BASE + 'vendor/xlsx.full.min.js');
    if (!window.CurriculumParser) await ld(BASE + 'js/parser.js');
    const wb = XLSX.read(await SI.fetch(idx), { type: 'array' });
    if (sheetRe) { const keep = wb.SheetNames.filter((n) => sheetRe.test(n)); if (keep.length) wb.SheetNames = keep; }
    const d = SI.d = CurriculumParser.parse(wb, XLSX, {});
    SI.L = SI.lines(d);
    const sem = {}; d.fixed.forEach((s) => s.semesters.forEach((k) => (sem[k] = (sem[k] || 0) + s.credits))); d.groups.forEach((g) => (sem[g.semester] = (sem[g.semester] || 0) + g.totalCredits));
    return JSON.stringify({ sheets: wb.SheetNames, sheet: d.sourceSheet, school: d.school, n: SI.L.length, summary: d.summary, cre: d.creativeCredits, warn: d.warnings, sem, notes: (d.notes || '').slice(0, 300) });
  };
  SI.out = (a, b) => SI.L.slice(a, b).join('\n');
  // ---- pdf ----
  SI.pdf = async (idx) => {
    if (!window.pdfjsLib) { await ld('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'); pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'; }
    const B = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/'; SI.doc = await pdfjsLib.getDocument({ data: await SI.fetch(idx), cMapUrl: B + 'cmaps/', cMapPacked: true, standardFontDataUrl: B + 'standard_fonts/' }).promise; SI.pages = [];
    for (let i = 1; i <= SI.doc.numPages; i++) { const p = await SI.doc.getPage(i); SI.pages.push((await p.getTextContent()).items); }
    return SI.doc.numPages + ' pages\n' + SI.pages.map((t, i) => (i + 1) + ': ' + t.map((x) => x.str).join('').replace(/\s+/g, '').slice(0, 70)).join('\n');
  };
  SI.rows = (pi, tol) => { tol = tol || 2; const it = SI.pages[pi].filter((x) => x.str.trim()); const rows = []; it.forEach((x) => { const y = Math.round(x.transform[5]); let r = rows.find((r) => Math.abs(r.y - y) <= tol); if (!r) { r = { y, c: [] }; rows.push(r); } r.c.push([Math.round(x.transform[4]), x.str.trim()]); }); rows.sort((a, b) => b.y - a.y); return rows.map((r) => r.y + ': ' + r.c.sort((a, b) => a[0] - b[0]).map((c) => c[0] + '~' + c[1]).join(' ')); };
  // cfg: {t,n,b,o,S:[6 x], w}
  SI.cmp = (pi, cfg) => { const w = cfg.w || 11, tol = cfg.tol || 2; const it = SI.pages[pi].filter((x) => x.str.trim()); const rows = []; it.forEach((x) => { const y = Math.round(x.transform[5]); let r = rows.find((r) => Math.abs(r.y - y) <= tol); if (!r) { r = { y, c: [] }; rows.push(r); } r.c.push([x.transform[4], x.str.trim()]); }); rows.sort((a, b) => b.y - a.y); const S = cfg.S; const rng = (a, b, j) => (r) => r.c.filter((x) => x[0] >= a && x[0] < b).map((x) => x[1]).join(j || '');
    return rows.map((r) => { r.c.sort((a, b) => a[0] - b[0]); const sm = S.map((s) => r.c.filter((x) => x[0] >= s - w && x[0] < s + w).map((x) => x[1]).join('') || '.').join(','); return r.y + '|' + rng(0, cfg.t)(r) + '|' + rng(cfg.t, cfg.n)(r) + '|' + rng(cfg.n, cfg.b, ' ')(r) + '|' + rng(cfg.b, cfg.o)(r) + '|' + rng(cfg.o, S[0] - w)(r) + '|' + (sm === '.,.,.,.,.,.' ? '-' : sm) + '|' + rng(S[5] + w, 9999, ' ')(r); }).filter((l) => !/^\d+\|[^|]*\|\|\|\|\|-\|$/.test(l)); };
  SI.show = async (n, scale, top) => { const p = await SI.doc.getPage(n); const vp = p.getViewport({ scale }); let ov = document.getElementById('__ov'); if (!ov) { ov = document.createElement('div'); ov.id = '__ov'; ov.style.cssText = 'position:fixed;inset:0;z-index:999999;background:#fff;overflow:auto'; document.body.appendChild(ov); } ov.innerHTML = ''; const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; ov.appendChild(c); await p.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; ov.scrollTop = top || 0; return vp.width + 'x' + vp.height; };
  SI.hide = () => { const ov = document.getElementById('__ov'); if (ov) ov.remove(); };
  // ---- hwp (HWP 5 바이너리) ----
  const cfb = (b) => { const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); const ss = 1 << dv.getUint16(30, true), mss = 1 << dv.getUint16(32, true); const sec = (i) => 512 + i * ss;
    const difat = []; for (let i = 0; i < 109; i++) { const v = dv.getUint32(76 + i * 4, true); if (v < 0xFFFFFFFA) difat.push(v); } let nd = dv.getUint32(68, true), cnt = dv.getUint32(72, true); while (cnt-- > 0 && nd < 0xFFFFFFFA) { for (let i = 0; i < ss / 4 - 1; i++) { const v = dv.getUint32(sec(nd) + i * 4, true); if (v < 0xFFFFFFFA) difat.push(v); } nd = dv.getUint32(sec(nd) + ss - 4, true); }
    const fat = []; difat.forEach((s) => { for (let i = 0; i < ss / 4; i++) fat.push(dv.getUint32(sec(s) + i * 4, true)); });
    const chain = (s) => { const r = []; while (s < 0xFFFFFFFA && r.length < 1e6) { r.push(s); s = fat[s]; } return r; };
    const readChain = (s) => { const c = chain(s); const out = new Uint8Array(c.length * ss); c.forEach((x, i) => out.set(b.subarray(sec(x), sec(x) + ss), i * ss)); return out; };
    const dir = readChain(dv.getUint32(48, true)); const ddv = new DataView(dir.buffer); const ents = []; for (let o = 0; o + 128 <= dir.length; o += 128) { const nl = ddv.getUint16(o + 64, true); let name = ''; for (let i = 0; i < nl / 2 - 1; i++) name += String.fromCharCode(ddv.getUint16(o + i * 2, true)); ents.push({ name, type: dir[o + 66], start: ddv.getUint32(o + 116, true), size: ddv.getUint32(o + 120, true) }); }
    const minifat = []; if (dv.getUint32(64, true) > 0) { const mf = readChain(dv.getUint32(60, true)); const mdv = new DataView(mf.buffer); for (let i = 0; i < mf.length / 4; i++) minifat.push(mdv.getUint32(i * 4, true)); }
    const ministream = readChain(ents[0].start);
    const get = (name) => { const e = ents.find((x) => x.name === name); if (!e) return null; if (e.size >= 4096) return readChain(e.start).subarray(0, e.size); const out = new Uint8Array(e.size); let s = e.start, p = 0; while (p < e.size) { const n = Math.min(mss, e.size - p); out.set(ministream.subarray(s * mss, s * mss + n), p); p += n; s = minifat[s]; } return out; };
    return { ents, get }; };
  const tryInf = async (u) => { const ds = new DecompressionStream('deflate-raw'); const w = ds.writable.getWriter(); w.write(u).catch(() => {}); w.close().catch(() => {}); const rd = ds.readable.getReader(); const parts = []; let n = 0; try { for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; } } catch (e) { return { err: e.message }; } const o = new Uint8Array(n); let p = 0; parts.forEach((x) => { o.set(x, p); p += x.length; }); return { o }; };
  const inflate = async (raw) => { let r = await tryInf(raw); if (r.o) return r.o; let lo = 1, hi = raw.length; for (let k = 0; k < 40 && lo < hi; k++) { const mid = (lo + hi) >> 1; r = await tryInf(raw.subarray(0, mid)); if (r.o) return r.o; if (/junk/i.test(r.err)) hi = mid; else lo = mid + 1; } r = await tryInf(raw.subarray(0, lo)); return r.o || null; };
  const recs = (sec) => { const dv = new DataView(sec.buffer, sec.byteOffset, sec.byteLength); const out = []; let o = 0; while (o + 4 <= sec.length) { const h = dv.getUint32(o, true); o += 4; const tag = h & 0x3FF, lvl = (h >>> 10) & 0x3FF; let sz = h >>> 20; if (sz === 0xFFF) { sz = dv.getUint32(o, true); o += 4; } out.push({ tag, lvl, d: sec.subarray(o, Math.min(o + sz, sec.length)) }); o += sz; } return out; };
  const txt = (d) => { const v = new DataView(d.buffer, d.byteOffset, d.byteLength); let s = '', i = 0; while (i + 1 < d.length) { const c = v.getUint16(i, true); if (c < 32) { if ([0, 10, 13, 24, 25, 26, 27, 28, 29, 30, 31].includes(c)) i += 2; else i += 16; } else { s += String.fromCharCode(c); i += 2; } } return s; };
  const summarize = () => SI.tables.map((t, i) => i + ': rows ' + (Math.max(...t.cells.map((c) => c.r)) + 1) + ' | ' + SI.body.slice(Math.max(0, t.at - 2), t.at).join(' / ').slice(0, 60) + ' | ' + t.cells.slice(0, 4).map((c) => c.t.join('')).join(',').slice(0, 40)).join('\n');
  SI.hwp = async (idx) => {
    const C = cfb(await SI.fetch(idx)); const fh = C.get('FileHeader'); const comp = fh[36] & 1;
    SI.tables = []; SI.body = []; let cur = null;
    for (const e of C.ents.filter((x) => /^Section\d+$/.test(x.name)).sort((a, b) => +a.name.slice(7) - +b.name.slice(7))) {
      let sec = C.get(e.name); if (comp) sec = await inflate(sec);
      recs(sec).forEach((r) => {
        if (r.tag === 77) SI.tables.push({ at: SI.body.length, cells: [] });
        else if (r.tag === 72 && r.d.length >= 16 && SI.tables.length) { const v = new DataView(r.d.buffer, r.d.byteOffset, r.d.byteLength); cur = { c: v.getUint16(8, true), r: v.getUint16(10, true), cs: v.getUint16(12, true), rs: v.getUint16(14, true), t: [] }; SI.tables[SI.tables.length - 1].cells.push(cur); }
        else if (r.tag === 67) { const t = txt(r.d); if (r.lvl >= 3 && cur) cur.t.push(t); else { SI.body.push(t); cur = null; } }
      });
    }
    return summarize();
  };
  SI._cfb = cfb; SI._inflate = inflate; SI._recs = recs; SI._txt = txt;
  // 문서 순서대로 그림 번호(BinItemID): 그림 개체(태그 85) offset 71
  SI.hwpOrder = async (idx) => { const C = cfb(await SI.fetch(idx)); const comp = C.get('FileHeader')[36] & 1; const out = []; for (const e of C.ents.filter((x) => /^Section\d+$/.test(x.name))) { let sec = C.get(e.name); if (comp) sec = await inflate(sec); recs(sec).forEach((r) => { if (r.tag === 67 && r.lvl < 3) { const t = txt(r.d).trim(); if (t) out.push(t.slice(0, 30)); } if (r.tag === 85 && r.d.length > 73) out.push('[BIN' + (r.d[71] | (r.d[72] << 8)) + ']'); }); } return out.join('\n'); };
  // 짧게 보기: SI.cmp 결과를 '라벨|유형|과목|운영|학기6|오른쪽'으로
  SI.d = (pi, cfg) => SI.cmp(pi, cfg).map((l) => { const f = l.split('|'); if (f.length < 7) return l; return [f[1].replace(/\s/g, ''), f[2], f[3], f[5], f[6] === '-' ? '-' : f[6].split(',').join(' '), f[7]].join('|'); }).filter((l) => !/^\|\|\|\|-\|$/.test(l));
  // HWP 안에 그림으로 들어간 표: BinData 그림을 꺼내 화면에 띄움
  const isImg = (d) => (d[0] === 0x89 && d[1] === 0x50) || (d[0] === 0xFF && d[1] === 0xD8) || (d[0] === 0x42 && d[1] === 0x4D) || (d[0] === 0x47 && d[1] === 0x49);
  SI.hwpImgs = async (idx) => {
    const C = cfb(await SI.fetch(idx)); SI.imgs = [];
    for (const e of C.ents.filter((x) => /^BIN[0-9A-F]+\.\w+$/i.test(x.name)).sort((a, b) => a.name.localeCompare(b.name))) {
      let d = C.get(e.name); if (!isImg(d)) { const o = await inflate(d); if (o) d = o; }
      const ext = e.name.split('.').pop().toLowerCase(); SI.imgs.push({ name: e.name, size: d.length, url: URL.createObjectURL(new Blob([d], { type: 'image/' + (ext === 'jpg' ? 'jpeg' : ext) })) });
    }
    return SI.imgs.map((x, i) => i + ' ' + x.name + ' ' + x.size).join('\n');
  };
  SI.img = async (i, w, top) => { let ov = document.getElementById('__ov'); if (!ov) { ov = document.createElement('div'); ov.id = '__ov'; ov.style.cssText = 'position:fixed;inset:0;z-index:999999;background:#fff;overflow:auto'; document.body.appendChild(ov); } ov.innerHTML = ''; const im = new Image(); im.src = SI.imgs[i].url; await im.decode(); im.style.width = (w || im.naturalWidth) + 'px'; ov.appendChild(im); ov.scrollTop = top || 0; return im.naturalWidth + 'x' + im.naturalHeight; };
  // ---- hwpx ----
  SI.hwpx = async (idx) => {
    if (!window.JSZip) await ld('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
    const z = await JSZip.loadAsync(await SI.fetch(idx)); SI.tables = []; SI.body = [];
    const names = Object.keys(z.files).filter((n) => /Contents\/section\d+\.xml$/.test(n)).sort();
    for (const n of names) {
      const doc = new DOMParser().parseFromString(await z.file(n).async('string'), 'application/xml');
      const walk = (el, inTbl) => { for (const ch of el.children) { const ln = ch.localName; if (ln === 'tbl' && !inTbl) { const t = { at: SI.body.length, cells: [] }; SI.tables.push(t); ch.querySelectorAll(':scope > tr > tc').forEach((tc) => { const a = [...tc.children].find((x) => x.localName === 'cellAddr'), sp = [...tc.children].find((x) => x.localName === 'cellSpan'); t.cells.push({ c: +a.getAttribute('colAddr'), r: +a.getAttribute('rowAddr'), cs: +(sp ? sp.getAttribute('colSpan') : 1), rs: +(sp ? sp.getAttribute('rowSpan') : 1), t: [...tc.getElementsByTagNameNS('*', 'p')].map((p) => [...p.getElementsByTagNameNS('*', 't')].map((x) => x.textContent).join('')) }); }); } else if (ln === 'p' && !inTbl) { const own = [...ch.getElementsByTagNameNS('*', 't')].filter((x) => !x.closest || true); const hasTbl = ch.getElementsByTagNameNS('*', 'tbl').length; if (hasTbl) walk(ch, false); else SI.body.push(own.map((x) => x.textContent).join('')); } else walk(ch, inTbl); } };
      walk(doc.documentElement, false);
    }
    return summarize();
  };
  // 표 → 행 문자열. cols: {g,t,n,o,s0,cr,rq,nt}
  SI.mk = (ti, cols) => { cols = cols || { g: 1, t: 2, n: 3, o: 5, s0: 6, cr: 12, rq: 13 }; const g = {}; SI.tables[ti].cells.forEach((c) => { (g[c.r] = g[c.r] || {})[c.c] = { t: c.t.join('/').replace(/　/g, '').trim(), rs: c.rs }; });
    return Object.keys(g).map(Number).sort((a, b) => a - b).map((r) => { const x = g[r]; const f = (i) => (i === undefined ? '' : x[i] === undefined ? '^' : x[i].t); return r + '|' + [cols.g, cols.t, cols.n, cols.o].map(f).join('|') + '|' + [0, 1, 2, 3, 4, 5].map((k) => { const i = cols.s0 + k; return x[i] === undefined ? '^' : x[i].t ? x[i].t + (x[i].rs > 1 ? '#' + x[i].rs : '') : '.'; }).join(',') + '|' + [cols.nt, cols.cr, cols.rq].map(f).join('|'); }); };
  // 배당표를 사이트 파서로 바로 변환: 결과는 SI.L(F/G/S/R 줄), SI.o(a,b)로 나눠 보기
  const run = (wb) => { const d = SI.d = CurriculumParser.parse(wb, XLSX, {}); SI.L = SI.lines(d); const sem = {}; d.fixed.forEach((s) => s.semesters.forEach((k) => (sem[k] = (sem[k] || 0) + s.credits))); d.groups.forEach((g) => (sem[g.semester] = (sem[g.semester] || 0) + g.totalCredits)); return JSON.stringify({ n: SI.L.length, summary: d.summary, cre: d.creativeCredits, warn: d.warnings, sem, notes: (d.notes || '').slice(0, 400) }); };
  const need = async () => { if (!window.XLSX) await ld(BASE + 'vendor/xlsx.full.min.js'); if (!window.CurriculumParser) await ld(BASE + 'js/parser.js'); };
  SI.o = (a, b) => SI.L.slice(a, b).map((l) => l.replace(/^S\|/, '')).join('\n');
  // xlsx: 헤더 앞 번호('1)과목') 떼고, 공백만 있는 칸은 비움. re로 시트 고르기
  SI.px = async (idx, re) => { await need(); const wb = XLSX.read(await SI.fetch(idx), { type: 'array' }); for (const n of wb.SheetNames) { const ws = wb.Sheets[n]; for (const k of Object.keys(ws)) { if (k[0] === '!') continue; const c = ws[k]; if (typeof c.v === 'string') { if (/^\s*\d+\)/.test(c.v)) { c.v = c.v.replace(/^\s*\d+\)\s*/, ''); c.w = c.v; } else if (!c.v.trim()) delete ws[k]; } } } const all = wb.SheetNames.slice(); if (re) { const keep = all.filter((n) => re.test(n)); if (keep.length) wb.SheetNames = keep; } return all.join(',') + ' ' + run(wb); };
  // HWP/HWPX 표(SI.tables[ti])를 워크시트로 바꿔 파서에 넣음. opt: {g0:구분 열, n:과목 열, o:운영학점 열, s0:1-1 열, fixO:true면 운영학점을 학기 칸 숫자로 맞춤}
  SI.tx = async (ti, opt) => { opt = opt || {}; await need(); const cells = SI.tables[ti].cells; const aoa = [], merges = []; const g0 = opt.g0 || 0, oc = opt.o || 5, s0 = opt.s0 || 6, nc = opt.n || 3;
    cells.forEach((c) => { let t = c.t.join(c.c === g0 ? '' : ' ').replace(/[\u3000\u00a0]/g, ' ').trim(); if (c.r < 3 && /교과목$/.test(t.replace(/\s/g, ''))) t = '과목'; (aoa[c.r] = aoa[c.r] || [])[c.c] = t; if (c.rs > 1 || c.cs > 1) merges.push({ s: { r: c.r, c: c.c }, e: { r: c.r + c.rs - 1, c: c.c + c.cs - 1 } }); });
    const fixes = []; for (let r = 0; r < aoa.length; r++) { aoa[r] = aoa[r] || []; for (let c = 0; c < aoa[r].length; c++) if (aoa[r][c] === undefined) aoa[r][c] = null; if (r >= 2 && aoa[r][nc] && opt.fixO) { for (let k = 0; k < 6; k++) { const v = aoa[r][s0 + k]; const m = v && String(v).trim().match(/^\[?(\d+)\]?$/); if (m) { if (String(aoa[r][oc]).trim() !== m[1]) { fixes.push(aoa[r][nc] + ' ' + aoa[r][oc] + '>' + m[1]); aoa[r][oc] = m[1]; } break; } } } }
    const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!merges'] = merges; for (const k of Object.keys(ws)) { if (k[0] === '!') continue; const c = ws[k]; if (typeof c.v === 'string' && !c.v.trim()) delete ws[k]; }
    return 'fixes:' + fixes.join(',') + ' ' + run({ SheetNames: ['입학생'], Sheets: { 입학생: ws } }); };
  SI.hdr = (ti, n) => SI.tables[ti].cells.filter((c) => c.r < (n || 3)).map((c) => `${c.r},${c.c}${c.cs > 1 ? 'x' + c.cs : ''}:${c.t.join('/')}`).join(' ; ');
})();
