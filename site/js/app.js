/* 고교 선택과목 시뮬레이터 */
(function () {
  'use strict';

  const SEMS = ['1-1', '1-2', '2-1', '2-2', '3-1', '3-2'];
  const SEM_LABEL = (k) => k.replace(/^(\d)-(\d)$/, '$1학년 $2학기');
  const GROUP_ORDER = ['국어', '수학', '영어', '사회', '과학', '체육', '예술', '기술·가정/정보', '제2외국어/한문', '교양', '전문 교과'];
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
  let alt = new Set();  // 교차 이수: 다른 학기로 바꾼 학교지정 과목 index
  let majors = { presets: [] }; let majorId = '';
  let hideRemote = false;
  let sex = '';          // 학생 성별: 'M' 여고 제외 · 'F' 남고 제외 · '' 밝히지 않음(모두 보기). 이 기기에만 저장
  let contacts = { schools: {} }; // 학교별 공개 연락처와 남고/여고/공학 구분 (data/contacts.json)
  let undoPicks = null;  // 추천 채우기 직전 선택
  let okOpen = false;    // 점검 카드: '통과한 점검'을 펼쳐 두었는지
  let slotOpen = null;   // 여러 안 저장: 직접 접거나 펼친 상태 (null이면 저장한 안이 있을 때만 펼침)
  const contactOf = (id) => contacts.schools[id] || null;
  // 남고 'M' · 여고 'F' · 공학 'C'. 목록에 없는 학교는 이름으로만 짐작
  const sexOf = (x) => (contactOf(x.id) || {}).sex || (/여자고등학교|여고$/.test(x.name || '') ? 'F' : 'C');
  const offSex = (x) => (sex === 'M' && sexOf(x) === 'F') || (sex === 'F' && sexOf(x) === 'M');
  const OFF_LABEL = { M: '여고', F: '남고' };
  // 받침에 맞는 조사 (한글로 끝나지 않으면 둘 다 표기)
  const josa = (w, a, b) => { const c = String(w).charCodeAt(String(w).length - 1) - 0xac00; if (c < 0 || c > 11171) return w + a + '(' + b + ')'; const t = c % 28; return w + (t && !(a === '으로' && t === 8) ? a : b); };
  const LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  let hints = {};
  let guide = { subjects: {} }; // 과목 설명 PDF
  const guideOf = (name) => guide.subjects[key(name)];
  const infoLink = (name) => guideOf(name) ? `<button type="button" class="info" data-info="${esc(name)}" aria-label="${esc(name)} 과목 설명">ⓘ</button>` : '';

  // ---------- 데이터 로드 ----------
  // 헤더가 위에 붙어 있는 넓은 화면에서만 그 높이만큼 점검 카드를 내려 붙임
  function syncHeaderH() {
    const top = document.querySelector('.top');
    const h = top && getComputedStyle(top).position === 'sticky' ? top.offsetHeight : 0;
    document.documentElement.style.setProperty('--hh', h + 'px');
  }
  // 표가 화면 폭에 들어가면 페이지와 함께 내리고(제목 줄은 헤더 밑에 붙음), 더 넓으면 표 안에서 움직이게 한다
  function fitTables() {
    ['#fullTable', '#cmpTable'].forEach((s) => {
      const b = $(s), t = b.querySelector('table'); if (!t || !b.clientWidth) return;
      b.classList.add('fit'); if (t.offsetWidth > b.clientWidth + 1) b.classList.remove('fit');
    });
  }
  async function init() {
    syncHeaderH(); window.addEventListener('resize', () => { syncHeaderH(); fitTables(); });
    if (window.ResizeObserver) new ResizeObserver(syncHeaderH).observe(document.querySelector('.top'));
    bindTabs();
    $('#btnReset').onclick = () => { if (data && confirmReset()) { Object.keys(picks).forEach((g) => (picks[g] = new Set())); save(); renderAll(); } };
    $('#btnShare').onclick = share;
    $('#btnPlan').onclick = () => showTab('plan');
    $('#fileInput').addEventListener('change', onUpload);
    const getJ = (u, d) => fetch(u).then((r) => (r.ok ? r.json() : d)).catch(() => d);
    let cfg;
    [hints, schools, guide, cfg, majors, contacts] = await Promise.all([getJ('data/hints.json', {}), getJ('data/schools.json', []), getJ('data/guide.json', { subjects: {} }), getJ('data/config.json', null), getJ('data/majors.json', { presets: [] }), getJ('data/contacts.json', { schools: {} })]);
    if (cfg) config = cfg;
    if (!majors || !majors.presets) majors = { presets: [] };
    if (!contacts || !contacts.schools) contacts = { schools: {} };
    majorId = LS.get('sim:major', ''); hideRemote = LS.get('sim:hideRemote', false); sex = LS.get('sim:sex', LS.get('sim:noGirls', false) ? 'M' : ''); if (sex !== 'M' && sex !== 'F') sex = '';
    $('#btnPng').onclick = savePlanPng;
    $('#btnUploadJump').onclick = () => { showTab('table'); const c = $('#uploadCard'); c.scrollIntoView({ behavior: 'smooth', block: 'center' }); c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); };
    bindCompare();
    bindReport();
    const local = loadLocalSchool();
    const h = parseHash();
    const all = () => schools.concat(loadLocalSchool() ? [{ id: 'local', name: loadLocalSchool().school + ' (내가 올린 파일)', year: loadLocalSchool().year || 0 }] : []);
    const first = (h && all().some((s) => s.id === h.s) && h.s) || (schools[0] && schools[0].id) || (local && 'local');
    if (!first) { $('#groups').innerHTML = '<div class="card">등록된 학교가 없습니다.</div>'; return; }
    const ysel = $('#yearSelect'), dsel = $('#sidoSelect'), gsel = $('#guSelect'), sel = $('#schoolSelect');
    const regionOf = (x) => { if (x.id === 'local') return ['내 파일', '']; const r = (x.region || '').trim().split(/\s+/); return [r[0] || '기타', r.slice(1).join(' ')]; };
    const inYear = () => { const y = +ysel.value; return all().filter((x) => !y || x.year === y || (x.id === 'local' && !x.year)); };
    const opts = (arr, cur) => arr.map((v) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(v || '전체')}</option>`).join('');
    const ko = (a, b) => a.localeCompare(b, 'ko');
    fillYears = (yearWanted, idWanted) => {
      const years = [...new Set(all().map((x) => x.year).filter(Boolean))].sort((a, b) => b - a);
      ysel.innerHTML = years.map((y) => `<option value="${y}">${y}학년도 입학생</option>`).join('');
      if (yearWanted) ysel.value = String(yearWanted);
      fillSidos(idWanted);
    };
    const fillSidos = (idWanted) => {
      const want = idWanted ? all().find((x) => x.id === idWanted) : null;
      const sidos = [...new Set(inYear().map((x) => regionOf(x)[0]))].sort(ko);
      dsel.innerHTML = opts(sidos, want ? regionOf(want)[0] : dsel.value);
      fillGus(idWanted);
    };
    const fillGus = (idWanted) => {
      const want = idWanted ? all().find((x) => x.id === idWanted) : null;
      const gus = [...new Set(inYear().filter((x) => regionOf(x)[0] === dsel.value).map((x) => regionOf(x)[1]).filter(Boolean))].sort(ko);
      gsel.innerHTML = (gus.length > 1 ? '<option value="">구 전체</option>' : '') + opts(gus, want ? regionOf(want)[1] : gsel.value);
      gsel.hidden = !gus.length;
      fillSchools(idWanted);
    };
    const fillSchools = (idWanted) => {
      sel.innerHTML = inYear().filter((x) => regionOf(x)[0] === dsel.value && (!gsel.value || regionOf(x)[1] === gsel.value) && (!offSex(x) || x.id === idWanted)).sort((a, b) => ko(a.name, b.name))
        .map((x) => `<option value="${esc(x.id)}">${esc(x.name)}${!gsel.value && regionOf(x)[1] ? ' · ' + esc(regionOf(x)[1]) : ''}</option>`).join('') || '<option value="">조건에 맞는 학교가 없어요</option>';
      if (idWanted) sel.value = idWanted;
    };
    window.__pickSchool = (id) => fillYears((all().find((x) => x.id === id) || {}).year, id);
    const go = () => { if (sel.value && (!data || sel.value !== data.id)) changeSchool(sel.value); };
    ysel.addEventListener('change', () => { fillSidos(); go(); });
    dsel.addEventListener('change', () => { fillGus(); go(); });
    gsel.addEventListener('change', () => { fillSchools(); go(); });
    sel.addEventListener('change', () => changeSchool(sel.value));
    const setSex = (v) => {
      sex = v; LS.set('sim:sex', v); syncSex();
      const cur = data && all().find((x) => x.id === data.id), keep = cur && !offSex(cur);
      fillSchools(keep ? cur.id : undefined);
      if (cur && !keep && sel.value) { const to = all().find((x) => x.id === sel.value); toast(`${josa(OFF_LABEL[v], '을', '를')} 빼고 보여 드려요. 학교를 ${josa(to.name, '으로', '로')} 바꿨어요.`); }
      go();
      if ($('#tab-compare').classList.contains('on')) renderCompare();
    };
    $('#sexPick').addEventListener('change', (e) => setSex(e.target.value));
    $('#cmpSex').addEventListener('change', (e) => setSex(e.target.value));
    $('#sexNote').onclick = () => { showTab('select'); $('#sexPick input:checked').focus(); };
    syncSex();
    fillYears((all().find((s) => s.id === first) || {}).year, first);
    sel.value = first;
    await loadSchool(first, h && h.s === first ? h.p : null, h && h.s === first ? h.a : null);
    // 이미 열려 있는 탭에서 다른 공유 링크를 열어도 그 선택이 보이게 (syncUrl()의 replaceState는 이 이벤트를 부르지 않음)
    window.addEventListener('hashchange', async () => {
      const n = parseHash(); if (!n || !all().some((x) => x.id === n.s)) return;
      window.__pickSchool(n.s);
      await loadSchool(n.s, n.p || null, n.a || null);
      showTab('select'); toast('링크에 담긴 선택을 불러왔어요');
    });
  }

  // 성별 선택 상태를 첫 화면·학교 비교·헤더 알림에 똑같이 표시
  function syncSex() {
    document.querySelectorAll('#sexPick input').forEach((r) => (r.checked = r.value === sex));
    $('#cmpSex').value = sex;
    const off = OFF_LABEL[sex];
    $('#sexHelp').textContent = (off ? `${josa(off, '을', '를')} 목록에서 뺐어요` : '고르면 여고나 남고를 목록에서 빼요') + ' · 이 기기에만 저장';
    const n = $('#sexNote'); n.hidden = !off; n.textContent = off ? off + ' 빼고 보는 중' : '';
  }
  function renderContact() {
    const c = data.id === 'local' ? null : contactOf(data.id);
    $('#schoolContact').innerHTML = c
      ? `<span><b>${esc(data.school)}</b> ${esc(c.by)}</span><a class="tel" href="tel:${esc(c.tel.replace(/-/g, ''))}">${esc(c.tel)}</a><a href="${esc(c.home)}" target="_blank" rel="noopener">학교 홈페이지</a><span class="muted small">전화해서 ‘교육과정부’를 연결해 달라고 하세요. <span class="nb">(${esc(contacts.checked || '')} 확인)</span></span>`
      : '<span class="muted small">이 학교 연락처는 아직 없어요. <a href="https://www.schoolinfo.go.kr" target="_blank" rel="noopener">학교알리미</a>에서 학교 이름으로 찾아보세요.</span>';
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

  async function loadSchool(id, encodedPicks, encodedAlt) {
    if (id === 'local') data = loadLocalSchool();
    else data = await (await fetch('data/' + id + '.json')).json();
    data.id = id;
    picks = {};
    data.groups.forEach((g) => (picks[g.id] = new Set()));
    alt = new Set();
    data._pairs = altPairs();
    if (encodedPicks) { decodePicks(encodedPicks); if (encodedAlt) { const m = b36(encodedAlt); data.fixed.forEach((s, i) => { if (hasBit(m, i) && s.altSemesters) alt.add(i); }); } }
    else restore();
    undoPicks = null;
    const banner = $('#schoolBanner');
    if (id === 'local') { banner.hidden = false; banner.textContent = '내가 올린 배당표로 보는 중입니다. 이 학교는 링크 공유가 되지 않고, 이 기기에서만 보입니다.'; }
    else if (data.warnings && data.warnings.length) { banner.hidden = false; banner.textContent = '배당표 변환 참고: ' + data.warnings.join(' / '); }
    else banner.hidden = true;
    document.title = data.school + ' 선택과목 시뮬레이터';
    $('#subTitle').textContent = (data.year ? data.year + '학년도 입학생 · ' : '') + '2022 개정 교육과정';
    renderContact();
    renderAll();
  }

  // 사용자가 화면에서 학교를 바꿀 때: 새로고침하거나 주소를 복사해도 그 학교가 열리게 주소도 함께 바꾼다
  async function changeSchool(id) { await loadSchool(id); syncUrl(); }

  // ---------- 저장 / 공유 ----------
  // 올린 배당표(local)는 이 기기에만 있으므로 선택 내용은 주소에 넣지 않는다
  function syncUrl() {
    history.replaceState(null, '', '#s=' + data.id + (data.id === 'local' ? '' : '&p=' + encodePicks() + (alt.size ? '&a=' + encodeAlt() : '')));
  }
  const storeKey = () => 'sim:picks:' + data.id;
  function save() {
    const o = {}; Object.keys(picks).forEach((g) => (o[g] = [...picks[g]]));
    o._alt = [...alt];
    try { localStorage.setItem(storeKey(), JSON.stringify(o)); } catch (e) {}
    syncUrl();
  }
  function restore() {
    try {
      const o = JSON.parse(localStorage.getItem(storeKey()) || '{}');
      Object.keys(o).forEach((g) => { if (picks[g]) o[g].forEach((i) => picks[g].add(i)); });
      (o._alt || []).forEach((i) => { if (data.fixed[i] && data.fixed[i].altSemesters) alt.add(i); });
    } catch (e) {}
  }
  // 공유 링크: 묶음별 선택을 비트마스크(36진수)로. 과목이 53개를 넘어도 정확하도록 BigInt 사용
  const bitsOf = (set) => { let m = 0n; set.forEach((i) => (m |= 1n << BigInt(i))); return m.toString(36); };
  const b36 = (str) => { let m = 0n; for (const ch of String(str || '').toLowerCase()) { const d = parseInt(ch, 36); if (Number.isNaN(d)) return 0n; m = m * 36n + BigInt(d); } return m; };
  const hasBit = (m, i) => ((m >> BigInt(i)) & 1n) === 1n;
  function encodePicks() { return data.groups.map((g) => bitsOf(picks[g.id])).join('.'); }
  function encodeAlt() { return bitsOf(alt); }
  // 교차 이수 짝: A(1-1, 교차 1-2) ↔ B(1-2, 교차 1-1)
  function altPairs() {
    const out = [], seen = new Set();
    data.fixed.forEach((s, i) => {
      if (!s.altSemesters || !s.altSemesters.length || seen.has(i)) return;
      const j = data.fixed.findIndex((t, k) => k !== i && !seen.has(k) && t.altSemesters && t.semesters[0] === s.altSemesters[0] && t.altSemesters[0] === s.semesters[0]);
      seen.add(i); if (j >= 0) seen.add(j);
      out.push(j >= 0 ? [i, j] : [i]);
    });
    return out;
  }
  const fixedSem = (s, i) => (alt.has(i) ? s.altSemesters[0] : s.semesters[0] || (s.altSemesters || [])[0]);
  function decodePicks(p) {
    p.split('.').forEach((part, gi) => {
      const g = data.groups[gi]; if (!g) return;
      const m = b36(part);
      g.options.forEach((_, i) => { if (hasBit(m, i)) picks[g.id].add(i); });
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

  // ---------- 선택 묶음의 순서와 이름 ----------
  // 화면에는 학년·학기 순서로 보여 준다. data.groups의 순서는 공유 링크(p=)의 자리이므로 바꾸면 안 된다
  const groupsBySem = () => data.groups.slice().sort((a, b) => SEMS.indexOf(a.semester) - SEMS.indexOf(b.semester));
  // 한 학기에 묶음이 여러 개일 때 붙이는 이름: 한 교과면 그 교과, 섞여 있으면 '여러 교과'. 같은 이름이 또 있을 때만 번호를 붙인다
  function groupName(g) {
    const same = data.groups.filter((x) => x.semester === g.semester);
    if (same.length < 2) return '';
    const base = (x) => (new Set(x.options.map((o) => o.group)).size === 1 ? x.options[0].group : '');
    const twins = same.filter((x) => base(x) === base(g));
    return twins.length > 1 ? `${base(g) || '묶음'} ${twins.indexOf(g) + 1}` : base(g) || '여러 교과';
  }
  const groupLabel = (g) => { const n = groupName(g); return SEM_LABEL(g.semester) + (n ? `(${n})` : ''); };

  // ---------- 계산 ----------
  function selectedSubjects() {
    const out = [];
    data.fixed.forEach((s, i) => out.push({ ...s, sem: fixedSem(s, i), fixed: true }));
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
    groupsBySem().forEach((g) => {
      const n = picks[g.id].size;
      if (n !== g.pick) allPicked = false;
      if (n > g.pick) checks.push({ s: 'bad', t: `${groupLabel(g)}: ${g.pick}과목만 고를 수 있어요 (지금 ${n}과목)` });
    });
    const pending = groupsBySem().filter((g) => picks[g.id].size < g.pick);
    if (pending.length) checks.push({ s: 'warn', t: '아직 다 고르지 않은 학기: ' + pending.map((g) => `${groupLabel(g)} ${picks[g.id].size}/${g.pick}`).join(', ') });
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

    // 학교별 특수 규칙
    (data.rules || []).forEach((r) => {
      const n = ruleCount(r, picks);
      const where = r.sems ? r.sems.map(SEM_LABEL).join('·') + ' ' : '';
      if (r.type === 'maxCount') checks.push(n <= r.n ? { s: 'ok', t: `${r.label}: ${n}/${r.n}과목 이하` } : { s: 'bad', t: `${r.label}: ${n}과목을 골랐어요 (최대 ${r.n}) · ${r.msg}` });
      if (r.type === 'minCount') checks.push(n >= r.n ? { s: 'ok', t: `${r.label}: ${n}과목 (최소 ${r.n})` } : { s: allPicked ? 'bad' : 'warn', t: `${r.label}: ${n}/${r.n}과목 · ${where}선택에서 더 골라야 해요` });
    });
    // 가능성 검사
    const stuck = !allPicked && !checks.some((c) => c.s === 'bad') ? analyze(picks) : null;
    if (stuck) checks.push({ s: 'bad', t: '지금 선택으로는 졸업 요건을 맞출 수 없어요: ' + stuck + '. 앞에서 고른 과목을 바꿔 보세요.' });

    const errors = checks.filter((c) => c.s === 'bad').length;
    return { list, byG, checks, soft, total, target, subjectCredits, allPicked, errors, nm, fixedNames };
  }


  // ---------- 과목 표시 태그 (온라인·공동교육과정 등) ----------
  function badgesOf(o) {
    const n = (o.note || '') + ' ' + (o.openType || '');
    const b = [];
    if (/온라인/.test(n)) b.push(['온라인', 'b-on']);
    if (/공유캠퍼스|공동교육과정|공동 교육과정/.test(n)) b.push(['공동교육과정', 'b-co']);
    if (/특목고/.test(n)) b.push(['특목고 과목', 'b-sp']);
    if (/교육감 승인/.test(n)) b.push(['교육감 승인', 'b-ap']);
    return b;
  }
  const isRemote = (o) => badgesOf(o).some((b) => b[1] === 'b-on' || b[1] === 'b-co');

  // ---------- 평가 방식 (2025 고1부터: 대부분 성취도 A~E + 석차 5등급) ----------
  // rank: 5등급 산출, abs: A~E만, ac: A~C만(체육·예술), p: P(교양·과학탐구실험), null: 확인 안 됨
  const RANK_GROUPS = ['국어', '수학', '영어', '사회', '과학', '기술·가정/정보', '제2외국어/한문'];
  const EVAL_TIP = { abs: '성취도 A~E만 나오고 석차등급은 없어요', ac: '성취도 A~C만 나오고 석차등급은 없어요', p: '이수 여부(P)만 기록돼요. 석차등급은 없어요' };
  function evalKind(o) {
    if (/추가 이수 안 함/.test(o.name)) return 'none';
    const g = guideOf(o.name);
    if (g && g.eval) { if (/5등급/.test(g.eval)) return 'rank'; if (/A~C/.test(g.eval)) return 'ac'; if (/A~E/.test(g.eval)) return 'abs'; if (/P/.test(g.eval)) return 'p'; }
    if (/^과학탐구실험/.test(key(o.name))) return 'p';
    if (o.group === '체육' || o.group === '예술') return 'ac';
    if (o.group === '교양') return 'p';
    if (o.type === '공통') return 'rank';
    if ((o.type === '일반' || o.type === '진로') && RANK_GROUPS.includes(o.group)) return 'rank';
    return null;
  }
  const evalBadge = (o) => { const k = evalKind(o); return EVAL_TIP[k] ? `<span class="bdg b-ab" title="${esc(EVAL_TIP[k])}">절대평가</span>` : ''; };

  // ---------- 짧은 안내 (모바일 탭용) ----------
  let toastT = null;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    requestAnimationFrame(() => t.classList.add('on'));
    clearTimeout(toastT); toastT = setTimeout(() => { t.classList.remove('on'); setTimeout(() => (t.hidden = true), 250); }, 4500);
  }

  // ---------- 학교별 특수 규칙 ----------
  function ruleCount(r, pk) {
    let n = 0;
    data.groups.forEach((g) => { if (r.sems && !r.sems.includes(g.semester)) return; pk[g.id].forEach((i) => { if (r.groups.includes(g.options[i].group)) n++; }); });
    return n;
  }

  // ---------- 가능성 검사: 남은 묶음으로 졸업 요건을 맞출 수 있는가 ----------
  const basicCap = (tot) => BASIC_MAX + Math.floor(Math.max(0, tot - 174) / 2);
  function analyze(pk) {
    const used = new Set(data.fixed.map((x) => key(x.name)));
    data.groups.forEach((g) => pk[g.id].forEach((i) => used.add(key(g.options[i].name))));
    const cur = {}; let curTotal = 0;
    const add = (o) => { cur[o.group] = (cur[o.group] || 0) + o.credits; curTotal += o.credits; };
    data.fixed.forEach(add); data.groups.forEach((g) => pk[g.id].forEach((i) => add(g.options[i])));
    const rem = data.groups.map((g) => ({ g, r: g.pick - pk[g.id].size, av: g.options.filter((o, i) => !pk[g.id].has(i) && !used.has(key(o.name))) }));
    if (rem.some((x) => x.r < 0)) return null;
    // 다 고른 묶음도 학점 범위(예: 택5, 16~18학점)를 지켰는지 본다
    const offRange = rem.find((x) => !x.r && x.g.totalMax && (() => { const t = [...pk[x.g.id]].reduce((a, i) => a + x.g.options[i].credits, 0); return t < x.g.totalCredits || t > x.g.totalMax; })());
    if (offRange) return `${SEM_LABEL(offRange.g.semester)} 묶음 합계가 ${offRange.g.totalCredits}~${offRange.g.totalMax}학점을 벗어나요`;
    const short = rem.find((x) => x.av.length < x.r);
    if (short) return `${SEM_LABEL(short.g.semester)} 묶음에 고를 수 있는 과목이 모자라요`;
    const best = (x, f, desc) => x.av.map(f).sort((a, b) => (desc ? b - a : a - b)).slice(0, x.r).reduce((a, b) => a + b, 0);
    const sumRem = (f, desc) => rem.reduce((a, x) => a + best(x, f, desc), 0);
    const sumOf = (gs) => gs.reduce((a, gn) => a + (cur[gn] || 0), 0);
    const lifeNeed = (data.requiredByGroup['교양'] && data.requiredByGroup['교양'].required) || 16;
    const bNow = sumOf(BASIC), lNow = sumOf(LIFE);
    const lifeDef = Math.max(0, lifeNeed - lNow);
    // 아직 모자란 교과(군) 필수 학점도 함께 따진다(모자란 만큼까지만 세어 상태 수를 줄임)
    const defs = Object.keys(data.requiredByGroup).filter((gn) => gn !== '교양').map((gn) => ({ gn, d: data.requiredByGroup[gn].required - (cur[gn] || 0) })).filter((x) => x.d > 0);
    for (const x of defs) {
      const mx = sumRem((o) => (o.group === x.gn ? o.credits : 0), true);
      if (mx < x.d) return `${x.gn} 필수 ${data.requiredByGroup[x.gn].required}학점을 채울 수 없어요`;
    }
    // 학교 규칙(X줄)의 과목 개수도 함께 센다: 최대 규칙은 남은 허용치+1까지, 최소 규칙은 모자란 개수까지
    // 같은 교과군·학기를 세는 규칙은 한 칸을 같이 쓰고, 남은 묶음에서 더 고를 수 없는 규칙은 아래 개별 검사에 맡긴다
    const touch = (r) => rem.some((x) => x.r > 0 && (!r.sems || r.sems.includes(x.g.semester)) && x.av.some((o) => r.groups.includes(o.group)));
    const rls = (data.rules || []).map((r) => { const now = ruleCount(r, pk); return { r, lim: r.type === 'maxCount' ? r.n - now : Math.max(0, r.n - now) }; }).filter((x) => (x.r.type === 'maxCount' || x.lim > 0));
    const bad0 = rls.find((x) => x.r.type === 'maxCount' && x.lim < 0); if (bad0) return bad0.r.msg;
    const dimKey = (r) => r.groups.slice().sort().join(',') + '@' + (r.sems ? r.sems.slice().sort().join(',') : '*');
    const dims = []; const rlx = rls.filter((x) => touch(x.r));
    rlx.forEach((x) => { const k = dimKey(x.r); let d = dims.find((y) => y.k === k); if (!d) { d = { k, r: x.r, cap: 0 }; dims.push(d); } x.d = dims.indexOf(d); d.cap = Math.max(d.cap, x.r.type === 'maxCount' ? x.lim + 1 : x.lim); });
    const R0 = 3 + defs.length;
    const caps = [Infinity, Infinity, lifeDef, ...defs.map((x) => x.d), ...dims.map((d) => d.cap)];
    const vec = (o, sem) => [o.credits, BASIC.includes(o.group) ? o.credits : 0, LIFE.includes(o.group) ? o.credits : 0, ...defs.map((x) => (o.group === x.gn ? o.credits : 0)), ...dims.map((d) => ((!d.r.sems || d.r.sems.includes(sem)) && d.r.groups.includes(o.group) ? 1 : 0))];
    const maxR = rlx.filter((x) => x.r.type === 'maxCount'), minR = rlx.filter((x) => x.r.type === 'minCount');
    const overMax = (a) => maxR.some((x) => a[R0 + x.d] > x.lim);
    const plus = (p, q) => p.map((v, k) => Math.min(v + q[k], caps[k]));
    const zero = caps.map(() => 0);
    // 상태 키: 칸마다 상한이 있으니 숫자 하나로 묶어 Map 키로 쓴다(너무 크면 문자열)
    const ub = caps.map((c, k) => (Number.isFinite(c) ? c : sumRem((o) => (k === 0 || BASIC.includes(o.group) ? o.credits : 0), true)));
    const mult = []; let span = 1; ub.forEach((u) => { mult.push(span); span *= u + 1; });
    const keyOf = span < 2 ** 52 ? (a) => { let h = 0; for (let k = 0; k < a.length; k++) h += a[k] * mult[k]; return h; } : (a) => a.join('|');
    // 남은 묶음별로 가능한 (학점, 국수영, 생활교양, 모자란 교과군…) 조합을 정확히 구한 뒤 합쳐 본다
    const minOk = (a) => minR.every((x) => a[R0 + x.d] >= x.lim);
    const allOk = (a) => bNow + a[1] <= basicCap(curTotal + a[0]) && a[2] >= lifeDef && defs.every((x, k) => a[3 + k] >= x.d) && minOk(a);
    const lastI = rem.reduce((li, x, i) => (x.r ? i : li), -1);
    let comb = new Map([[keyOf(zero), zero]]); let partial = false, feasible = false;
    for (let xi = 0; xi < rem.length; xi++) {
      const x = rem[xi];
      if (!x.r) continue;
      const g = x.g; const have = [...pk[g.id]].reduce((a, i) => a + g.options[i].credits, 0);
      const st = [new Map([[keyOf(zero), zero]])];
      for (let c = 0; c < x.r; c++) st.push(new Map());
      x.av.forEach((o) => {
        const v = vec(o, g.semester);
        for (let c = x.r - 1; c >= 0; c--) st[c].forEach((a) => { const n = plus(a, v); if (!overMax(n)) st[c + 1].set(keyOf(n), n); });
      });
      let opts = [...st[x.r].values()];
      if (g.totalMax) opts = opts.filter((a) => have + a[0] >= g.totalCredits && have + a[0] <= g.totalMax);
      if (!opts.length) return `${SEM_LABEL(g.semester)} 묶음을 ${g.totalCredits}~${g.totalMax}학점으로 맞출 수 없어요`;
      // 마지막 묶음: 조건을 모두 만족하는 조합이 하나라도 있으면 바로 통과(대부분의 과목은 여기서 끝남)
      if (xi === lastI && comb.size * opts.length > 2000) {
        const ca = [...comb.values()];
        outer: for (const a of ca) for (const b of opts) { const n = plus(a, b); if (!overMax(n) && allOk(n)) { feasible = true; break outer; } }
        if (feasible) break;
      }
      const nx = new Map();
      comb.forEach((a) => opts.forEach((b) => { const n = plus(a, b); if (!overMax(n)) nx.set(keyOf(n), n); }));
      comb = nx;
      if (!comb.size) { const r = maxR[0]; return r ? r.r.msg : `${SEM_LABEL(g.semester)} 묶음을 채울 수 없어요`; }
      if (comb.size > 20000) { partial = true; break; } // 안전장치: 너무 많으면 정확한 검사는 건너뜀
    }
    if (!partial && !feasible) {
      const states = [...comb.values()];
      const okB = states.filter((a) => bNow + a[1] <= basicCap(curTotal + a[0]));
      if (!okB.length) { const mn = Math.min(...states.map((a) => bNow + a[1])); return `국·수·영이 최소 ${mn}학점이 되어 상한을 넘어요`; }
      const okL = okB.filter((a) => a[2] >= lifeDef);
      if (!okL.length) {
        if (!states.some((a) => a[2] >= lifeDef)) return `기술·가정/정보·제2외국어/한문·교양을 ${lifeNeed}학점까지 채울 수 없어요`;
        return `국·수·영 상한과 기술·가정/정보·제2외국어/한문·교양 ${lifeNeed}학점을 함께 맞출 수 없어요`;
      }
      const okD = okL.filter((a) => defs.every((x, k) => a[3 + k] >= x.d));
      if (!okD.length) {
        const bad = defs.find((x, k) => !okL.some((a) => a[3 + k] >= x.d)) || defs[0];
        return `${bad.gn} 필수 ${data.requiredByGroup[bad.gn].required}학점을 다른 졸업 요건과 함께 채울 수 없어요`;
      }
      if (!okD.some(minOk)) {
        const bad = minR.find((x) => !okD.some((a) => a[R0 + x.d] >= x.lim));
        if (bad) return bad.r.msg;
        const r1 = minR[0];
        return `${r1 ? r1.r.label : '학교 규칙'}을(를) 다른 졸업 요건과 함께 맞출 수 없어요`;
      }
    }
    for (const r of data.rules || []) {
      const now = ruleCount(r, pk);
      const inR = rem.filter((x) => !r.sems || r.sems.includes(x.g.semester));
      const match = (x) => x.av.filter((o) => r.groups.includes(o.group)).length;
      if (r.type === 'maxCount') { const minAdd = inR.reduce((a, x) => a + Math.max(0, x.r - (x.av.length - match(x))), 0); if (now + minAdd > r.n) return r.msg; }
      if (r.type === 'minCount') { const maxAdd = inR.reduce((a, x) => a + Math.min(x.r, match(x)), 0); if (now + maxAdd < r.n) return r.msg; }
    }
    return null;
  }
  // 같은 묶음에서 교과군·학점이 같고 다른 묶음에 같은 이름이 없는 과목은 검사 결과가 같으니 한 번만 계산한다
  let riskMemo = null;
  function riskOf(gid, i) {
    const g = data.groups.find((x) => x.id === gid); const o = g.options[i]; const k = key(o.name);
    const shared = data.groups.some((x) => x.id !== gid && x.options.some((y) => key(y.name) === k));
    const mk = gid + '|' + o.group + '|' + o.credits + '|' + (shared ? k : '');
    if (riskMemo && riskMemo.has(mk)) return riskMemo.get(mk);
    const pk = {}; Object.keys(picks).forEach((x) => (pk[x] = new Set(picks[x])));
    pk[gid].add(i);
    const r = analyze(pk);
    if (riskMemo) riskMemo.set(mk, r);
    return r;
  }

  // ---------- 진로 권장 과목 ----------
  function majorReport(list) {
    const p = majors.presets.find((x) => x.id === majorId); if (!p) return null;
    const have = new Set(list.map((x) => key(x.name)));
    const haveGroup = (gn) => list.filter((x) => x.group === gn).length;
    const offered = new Set(data.fixed.map((x) => key(x.name)).concat(...data.groups.map((g) => g.options.map((o) => key(o.name)))));
    const offeredGroup = (gn) => data.fixed.concat(...data.groups.map((g) => g.options)).filter((o) => o.group === gn).length;
    const rows = p.reqs.map((r) => {
      let got, avail, names;
      if (r.group) { got = haveGroup(r.group); avail = offeredGroup(r.group); names = []; }
      else { names = r.of.map((n) => ({ n, has: have.has(key(n)), off: offered.has(key(n)) })); got = names.filter((x) => x.has).length; avail = names.filter((x) => x.off).length; }
      return { r, got, avail, names, st: got >= r.n ? 'ok' : avail < r.n ? 'na' : 'todo' };
    });
    return { p, rows };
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
    data.fixed.forEach((s, i) => { const k = fixedSem(s, i); (fixedBySem[k] = fixedBySem[k] || []).push(s); });
    const altHtml = data._pairs.length ? `<div class="alts"><div class="small"><b>반별 교차 이수</b> <span class="muted">반에 따라 학기를 바꿔 듣는 과목이에요. 내 반에 맞게 고르면 이수표가 정확해져요.</span></div>${data._pairs.map((pr) => {
      const a = data.fixed[pr[0]], b = pr[1] !== undefined ? data.fixed[pr[1]] : null;
      const sw = alt.has(pr[0]);
      const opt = (swap) => { const s1 = swap ? a.altSemesters[0] : a.semesters[0]; return b ? `${SEM_LABEL(s1)} ${a.name} · ${SEM_LABEL(swap ? b.altSemesters[0] : b.semesters[0])} ${b.name}` : `${josa(a.name, '을', '를')} ${SEM_LABEL(s1)}에`; };
      return `<div class="seg" role="radiogroup">${[false, true].map((v) => `<button type="button" class="${sw === v ? 'on' : ''}" data-pair="${pr.join(',')}" data-swap="${v ? 1 : 0}" aria-pressed="${sw === v}">${esc(opt(v))}</button>`).join('')}</div>`;
    }).join('')}</div>` : '';
    html += `<div class="card"><div class="group-head"><h3>학교지정 과목</h3><span class="muted small">모두 함께 듣는 과목 ${data.fixed.length}개 · ${data.summary.fixedCredits}학점</span></div>
      ${altHtml}<details><summary class="small muted">학기별로 펼쳐 보기</summary>${SEMS.map((k) => fixedBySem[k] ? `<div class="subj-block"><div class="gname">${SEM_LABEL(k)}</div><div class="fixed-list">${fixedBySem[k].map((s) => `<span>${esc(s.name)} <span class="cr">${s.credits}학점</span>${infoLink(s.name)}${s.altSemesters ? ' <em class="muted">(교차)</em>' : ''}</span>`).join('')}</div></div>` : '').join('')}</details></div>`;

    const anyRemote = data.groups.some((g) => g.options.some(isRemote));
    if (anyRemote) html += `<label class="filter small"><input type="checkbox" id="hideRemote" ${hideRemote ? 'checked' : ''}> 온라인학교·공동교육과정 과목 숨기기 <span class="muted">(우리 학교 교실 수업만 보기)</span></label>`;
    html += `<div class="legend muted small">
      <p><span class="nb"><span class="tag t-일반">일반</span> 교과의 기본 내용</span> <span class="nb"><span class="tag t-진로">진로</span> 심화·진로 관련</span> <span class="nb"><span class="tag t-융합">융합</span> 여러 교과·실생활 응용</span></p>
      <p><span class="bdg b-ab">절대평가</span> 표시 과목은 석차등급 없이 성취도만 나와요. 나머지는 성취도(A~E)와 5등급이 함께 나와요.</p>
      <p>점선 과목은 지금 고를 수 없는 과목이에요. 점선 과목이나 ⚠를 누르면 이유가 나와요.</p></div>`;
    const baseStuck = analyze(picks); riskMemo = new Map();
    groupsBySem().forEach((g) => {
      const n = picks[g.id].size;
      const cls = n === g.pick ? 'done' : n > g.pick ? 'over' : '';
      const cr = [...new Set(g.options.map((o) => o.credits))].sort((a, b) => a - b); const each = cr.length > 1 ? cr[0] + '~' + cr[cr.length - 1] : cr[0] || '';
      html += `<div class="card" id="card-${g.id}"><div class="group-head"><h3>${SEM_LABEL(g.semester)} 선택${groupName(g) ? ` <span class="muted small">(${esc(groupName(g))})</span>` : ''}</h3>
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
        if (hideRemote && !on && isRemote(o)) return;
        const risk = !on && !dis && !baseStuck ? riskOf(g.id, i) : null;
        const bd = badgesOf(o);
        const why = elsewhere && !on ? (ev.fixedNames.has(k) ? '학교지정 과목으로 이미 듣는 과목이에요' : '다른 학기 묶음에서 이미 고른 과목이에요. 같은 과목은 한 번만 들을 수 있어요') : full ? `이 묶음은 ${g.pick}과목을 다 골랐어요. 고른 과목 하나를 빼면 바꿀 수 있어요` : '';
        html += `<span class="chip ${on ? 'on' : ''} ${dis ? 'dis' : ''} ${risk ? 'risk' : ''}" role="checkbox" tabindex="0" aria-checked="${on}" data-g="${g.id}" data-i="${i}"${why ? ` data-why="${esc(why)}"` : ''} title="${esc(why || (risk ? '이 과목을 고르면 졸업 요건을 맞출 수 없어요: ' + risk : (o.note || '')))}">
          ${o.type ? `<span class="tag t-${esc(o.type)}">${esc(o.type)}</span>` : ''}${esc(o.name)}<span class="cr">${o.credits}학점</span>${bd.map((b) => `<span class="bdg ${b[1]}">${b[0]}</span>`).join('')}${evalBadge(o)}${risk ? `<button type="button" class="rk" data-risk="${esc(risk)}" aria-label="주의: 이유 보기">⚠</button>` : ''}${elsewhere && !on ? '<span class="dup">선택됨</span>' : ''}${infoLink(o.name)}</span>`;
      });
      if (cur !== null) html += '</div></div>';
      html += '</div>';
    });
    box.innerHTML = html;
    const hr = $('#hideRemote'); if (hr) hr.onchange = () => { hideRemote = hr.checked; LS.set('sim:hideRemote', hideRemote); renderAll(); };
    box.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
      const ids = b.dataset.pair.split(',').map(Number); const on = b.dataset.swap === '1';
      ids.forEach((i) => (on ? alt.add(i) : alt.delete(i))); save(); renderAll();
    }));
    box.querySelectorAll('.chip').forEach((el) => {
      const act = (e) => { if (e && e.target.closest('.info, .rk')) return; if (el.classList.contains('dis') && !el.classList.contains('on')) { if (el.dataset.why) toast(el.dataset.why); return; } toggle(el.dataset.g, +el.dataset.i, false); };
      el.addEventListener('click', act);
      el.addEventListener('keydown', (e) => { if (e.target !== el) return; if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); act(); } });
    });
  }

  function toggle(gid, i, disabled) {
    const s = picks[gid];
    undoPicks = null;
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
    // 고칠 것만 바로 보이게: 통과한 점검은 한 줄로 접어 둔다
    const li = (c) => `<li class="${c.s}">${c.s === 'ok' ? '✓' : c.s === 'bad' ? '✕' : '…'} ${esc(c.t).replace(/(\d학년) (\d학기)/g, '$1&nbsp;$2')}</li>`;
    const oks = ev.checks.filter((c) => c.s === 'ok');
    $('#checks').innerHTML = ev.checks.filter((c) => c.s !== 'ok').map(li).join('')
      + (ev.allPicked && !ev.errors ? '<li class="ok"><b>졸업 요건을 모두 채운 시간표예요!</b></li>' : '')
      + (oks.length ? `<li class="ok okd"><details ${okOpen ? 'open' : ''}><summary>통과한 점검 ${oks.length}개</summary><ul>${oks.map(li).join('')}</ul></details></li>` : '');
    const okd = $('#checks .okd summary'); if (okd) okd.onclick = () => (okOpen = !okd.parentNode.open);
    const st = ev.errors ? ['bad', `문제 ${ev.errors}건`] : ev.allPicked ? ['ok', '요건 충족'] : ['warn', '선택 중'];
    $('#mbar').innerHTML = `<span>학점 <b>${ev.total}/${ev.target}</b></span><span>과목 <b>${pickedN}/${needN}</b></span><span class="st ${st[0]}">${st[1]}</span>`;
    $('#mbar').onclick = () => { if (!$('#tab-select').classList.contains('on')) showTab('select'); const sd = $('#tab-select .side'); if (sd) sd.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    renderMajor(ev);
    renderSlots();
    $('#hintsBox').innerHTML = ev.soft.length ? `<details class="small"><summary>과목 순서 참고 ${ev.soft.length}건</summary><ul>${ev.soft.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></details>` : '';
  }

  function renderPlan(ev) {
    const perSem = {}; SEMS.forEach((k) => (perSem[k] = []));
    ev.list.forEach((s) => s.sem && perSem[s.sem] && perSem[s.sem].push(s));
    const creOf = (k) => data.creativeBySem ? data.creativeBySem[SEMS.indexOf(k)] : data.creativeCredits / 6;
    const sum = (k) => perSem[k].reduce((a, s) => a + s.credits, 0);
    SEMS.forEach((k) => perSem[k].sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group)));
    const cell = (k) => `<div class="plan-cell">${perSem[k].map((s) => `<span class="${s.fixed ? '' : 'mine'}">${esc(s.name)} <small>${s.credits}</small></span>`).join('')}</div>`;
    const es = evalStats(ev.list);
    const evTxt = (k) => `5등급 ${es.bySem[k].rank}과목${es.bySem[k].abs ? ` · 절대평가 ${es.bySem[k].abs}` : ''}${es.bySem[k].unk ? ` · 확인 필요 ${es.bySem[k].unk}` : ''}`;
    let h = `<table class="grid"><thead><tr>${SEMS.map((k) => `<th>${SEM_LABEL(k)}</th>`).join('')}</tr></thead><tbody><tr>`;
    h += SEMS.map((k) => `<td style="vertical-align:top">${cell(k)}</td>`).join('');
    h += `</tr></tbody><tfoot><tr>${SEMS.map((k) => `<td>교과 ${sum(k)} + 창체 ${creOf(k)} = ${sum(k) + creOf(k)}</td>`).join('')}</tr>
      <tr class="evrow">${SEMS.map((k) => `<td>${evTxt(k)}</td>`).join('')}</tr></tfoot></table>`;
    h += `<div class="plan-m">${SEMS.map((k) => `<div class="pm"><h4>${SEM_LABEL(k)}</h4>${cell(k)}<div class="pf">교과 ${sum(k)} + 창체 ${creOf(k)} = ${sum(k) + creOf(k)}<span>${evTxt(k)}</span></div></div>`).join('')}</div>`;
    $('#planTable').innerHTML = `<div class="plan-head"><b>${esc(data.school)}</b> · 총 ${ev.total}학점 <span class="muted small">(파란색 = 내가 고른 과목 · 숫자 = 학점)</span></div>` + h;
    $('#evalSum').innerHTML = `<b>평가 방식 요약</b> · 3년 동안 석차등급(5등급)이 나오는 과목 <b>${es.rank}</b>개, 석차등급 없이 성취도만 나오는 과목 <b>${es.abs}</b>개${es.unk ? `, 확인이 필요한 과목 ${es.unk}개(${esc(es.unkNames.join(', '))})` : ''}.
      <span class="muted">2025학년도 고1부터 대부분의 과목은 성취도(A~E)와 5등급이 함께 나오고, 사회·과학 융합선택 9과목과 체육·예술(A~C), 교양·과학탐구실험(P)은 석차등급이 없어요. 학교 개설 과목은 학교 안내를 확인하세요.</span>`;
    const maxG = Math.max(...Object.values(ev.byG), 1);
    $('#groupBars').innerHTML = `<div class="card"><h3>교과(군)별 이수 학점</h3><div class="bars">${GROUP_ORDER.filter((g) => ev.byG[g]).map((g) => {
      const req = g === '교양' ? null : (data.requiredByGroup[g] || {}).required;
      return `<span>${esc(g)}</span><div class="bar"><i style="width:${(ev.byG[g] / maxG) * 100}%"></i></div><span>${ev.byG[g]}${req ? `<span class="muted">/${req}</span>` : ''}</span>`;
    }).join('')}</div></div>`;
  }

  function evalStats(list) {
    const bySem = {}; SEMS.forEach((k) => (bySem[k] = { rank: 0, abs: 0, unk: 0 }));
    let rank = 0, abs = 0, unk = 0; const unkNames = [];
    list.forEach((s) => {
      const k = evalKind(s); if (k === 'none') return;
      const b = bySem[s.sem] || { rank: 0, abs: 0, unk: 0 };
      if (k === 'rank') { b.rank++; rank++; } else if (k) { b.abs++; abs++; } else { b.unk++; unk++; unkNames.push(s.name); }
    });
    return { bySem, rank, abs, unk, unkNames };
  }

  // ---------- 3년 이수표 이미지(PNG) ----------
  function savePlanPng() {
    if (!data) return;
    const ev = evaluate(); const es = evalStats(ev.list);
    const perSem = {}; SEMS.forEach((k) => (perSem[k] = []));
    ev.list.forEach((x) => x.sem && perSem[x.sem] && perSem[x.sem].push(x));
    SEMS.forEach((k) => perSem[k].sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group)));
    const creOf = (k) => (data.creativeBySem ? data.creativeBySem[SEMS.indexOf(k)] : data.creativeCredits / 6);
    const F = '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR","Pretendard",sans-serif';
    const W = 1240, pad = 28, colW = (W - pad * 2) / 6, rowH = 30, lineH = 17, top = 128;
    // 긴 과목명은 잘라내지 않고 두 줄까지 나눠 씀 (칸 높이를 줄 수에 맞춤)
    const mc = document.createElement('canvas').getContext('2d');
    const wrap = (t, w, font) => {
      mc.font = font; if (mc.measureText(t).width <= w) return [t];
      let cut = t.length; while (cut > 1 && mc.measureText(t.slice(0, cut)).width > w) cut--;
      const sp = t.lastIndexOf(' ', cut); if (sp > cut / 2) cut = sp;
      let rest = t.slice(cut).trim();
      if (mc.measureText(rest).width > w) { while (rest.length > 1 && mc.measureText(rest + '…').width > w) rest = rest.slice(0, -1); rest += '…'; }
      return [t.slice(0, cut).trim(), rest];
    };
    const fontOf = (sb) => `${sb.fixed ? 400 : 600} 13.5px ${F}`;
    SEMS.forEach((k) => perSem[k].forEach((sb) => { sb._ln = wrap(sb.name, colW - 44, fontOf(sb)); sb._h = rowH + (sb._ln.length - 1) * lineH; }));
    const colH = (k) => perSem[k].reduce((a, sb) => a + sb._h, 0);
    const bodyH = Math.max(...SEMS.map(colH), rowH);
    const H = top + 40 + bodyH + 130;
    const c = document.createElement('canvas'); const sc = 2; c.width = W * sc; c.height = H * sc;
    const x = c.getContext('2d'); x.scale(sc, sc);
    const rr = (px, py, w, h, r) => { x.beginPath(); if (x.roundRect) x.roundRect(px, py, w, h, r); else x.rect(px, py, w, h); };
    const fit = (t, w) => { if (x.measureText(t).width <= w) return t; while (t.length > 1 && x.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; };
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#1d2330'; let tf = 26; x.font = `700 ${tf}px ${F}`;
    while (tf > 16 && x.measureText(data.school + ' 3년 이수표').width > W - pad * 2) { tf--; x.font = `700 ${tf}px ${F}`; }
    x.fillText(data.school + ' 3년 이수표', pad, 48);
    x.fillStyle = '#6b7385'; x.font = `400 15px ${F}`;
    const st = ev.errors ? `확인할 문제 ${ev.errors}건` : ev.allPicked ? '졸업 요건을 모두 채운 시간표' : '아직 고르는 중';
    x.fillText(`${data.year ? data.year + '학년도 입학생 · ' : ''}총 ${ev.total}학점 · ${st} · 5등급 과목 ${es.rank}개 · 절대평가 ${es.abs}개`, pad, 76);
    x.fillStyle = '#2f5bd3'; rr(pad, 92, 14, 14, 3); x.fill(); x.fillStyle = '#6b7385'; x.font = `400 13px ${F}`; x.fillText('내가 고른 과목', pad + 20, 104);
    x.fillStyle = '#eef0f4'; rr(pad + 130, 92, 14, 14, 3); x.fill(); x.fillStyle = '#6b7385'; x.fillText('학교지정 과목', pad + 150, 104);
    SEMS.forEach((k, ci) => {
      const cx = pad + ci * colW;
      x.fillStyle = '#f3f5f9'; rr(cx + 3, top, colW - 6, 32, 6); x.fill();
      x.fillStyle = '#1d2330'; x.font = `600 15px ${F}`; x.fillText(SEM_LABEL(k), cx + 12, top + 21);
      let y = top + 40;
      perSem[k].forEach((sb) => {
        x.fillStyle = sb.fixed ? '#f1f3f7' : '#e8eefc'; rr(cx + 3, y, colW - 6, sb._h - 4, 6); x.fill();
        x.fillStyle = sb.fixed ? '#1d2330' : '#2f5bd3'; x.font = fontOf(sb);
        sb._ln.forEach((ln, li) => x.fillText(fit(ln, colW - 44), cx + 10, y + 18 + li * lineH));
        x.fillStyle = '#6b7385'; x.font = `400 12px ${F}`; x.textAlign = 'right'; x.fillText(String(sb.credits), cx + colW - 12, y + 18); x.textAlign = 'left';
        y += sb._h;
      });
      const sum = perSem[k].reduce((a, sb) => a + sb.credits, 0);
      const fy = top + 40 + bodyH + 8;
      x.fillStyle = '#1d2330'; x.font = `600 13px ${F}`; x.fillText(`교과 ${sum} + 창체 ${creOf(k)}`, cx + 10, fy + 14);
      x.fillStyle = '#6b7385'; x.font = `400 12px ${F}`; x.fillText(`5등급 ${es.bySem[k].rank}과목`, cx + 10, fy + 32);
    });
    const url = location.origin + location.pathname;
    x.fillStyle = '#9aa1af'; x.font = `400 12.5px ${F}`;
    x.fillText('모의 체험 결과예요. 실제 개설·수강신청은 학교 안내를 따르세요.', pad, H - 40);
    x.fillText('고교 선택과목 시뮬레이터 · ' + url.replace(/^https?:\/\//, ''), pad, H - 20);
    const name = `${data.school}_3년이수표.png`;
    c.toBlob(async (blob) => {
      if (!blob) { toast('이미지를 만들지 못했어요. 인쇄 / PDF 저장을 이용해 주세요.'); return; }
      try {
        const file = new File([blob], name, { type: 'image/png' });
        if (/Mobi/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
      } catch (e) { if (e && e.name === 'AbortError') return; }
      // 일부 브라우저는 한글 파일 이름을 무시하고 'download'로 저장하므로 내려받기는 영문 이름으로
      const fn = `${String(data.id).replace(/[^a-z0-9-]/gi, '') || 'school'}-3year-plan.png`;
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fn; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('이미지를 저장했어요: ' + fn);
    }, 'image/png');
  }

  function renderFull(ev) {
    let h = `<table class="grid"><thead><tr><th>구분</th><th>교과(군)</th><th>유형</th><th class="subj">과목</th><th>학점</th>${SEMS.map((k) => `<th>${k.replace('-', '-')}</th>`).join('')}</tr></thead><tbody>`;
    data.fixed.forEach((s) => {
      h += `<tr><td>학교지정</td><td>${esc(s.group)}</td><td>${esc(s.type)}</td><td class="l subj">${esc(s.name)} ${infoLink(s.name)}</td><td>${s.credits}</td>${SEMS.map((k) => `<td>${s.semesters.includes(k) ? s.credits : (s.altSemesters || []).includes(k) ? `[${s.credits}]` : ''}</td>`).join('')}</tr>`;
    });
    groupsBySem().forEach((g) => {
      g.options.forEach((o, i) => {
        const on = picks[g.id].has(i);
        h += `<tr class="sel ${on ? 'picked' : ''}"><td>${i === 0 ? `${g.grade}학년 선택<br><small>${SEM_LABEL(g.semester)} 택${g.pick}</small>` : ''}</td><td>${esc(o.group)}</td><td>${esc(o.type)}</td><td class="l subj">${esc(o.name)} ${infoLink(o.name)}${o.note ? ` <small class="muted">${esc(o.note)}</small>` : ''}</td><td>${o.credits}</td>${SEMS.map((k) => `<td>${k === g.semester ? (on ? '✔' : '○') : ''}</td>`).join('')}</tr>`;
      });
    });
    h += `</tbody><tfoot><tr><td colspan="5">교과 ${data.summary.subjectCredits} + 창체 ${data.creativeCredits}</td><td colspan="6">총 ${data.summary.totalLabel || data.summary.totalCredits}학점</td></tr></tfoot></table>`;
    $('#fullTable').innerHTML = h; fitTables();
    $('#schoolNotes').innerHTML = `<h3>학교 유의사항</h3>${data.notes ? `<div class="notes">${esc(data.notes)}</div>` : '<p class="muted">배당표에 적힌 유의사항이 없습니다.</p>'}${data.source ? `<p class="muted small">자료 출처: ${esc(data.source)}</p>` : ''}<p class="muted small">[n]은 교차 수강(반별로 학기를 바꿔 수강), ○는 선택 가능, ✔는 내가 고른 과목입니다.</p>`;
  }


  function renderMajor(ev) {
    const box = $('#majorBox'); if (!box || !majors.presets.length) return;
    const opts = majors.presets.map((p) => `<option value="${esc(p.id)}" ${p.id === majorId ? 'selected' : ''}>${esc(p.label)}</option>`).join('');
    let h = `<h3>진로 권장 과목 점검</h3><select id="majorSel" class="msel"><option value="">희망 대학·학과 계열 고르기</option>${opts}</select>`;
    const rep = majorReport(ev.list);
    if (rep) {
      h += `<ul class="checks mrep">${rep.rows.map((x) => {
        const mark = x.st === 'ok' ? '✓' : x.st === 'na' ? '!' : '…';
        const cls = x.st === 'ok' ? 'ok' : x.st === 'na' ? 'bad' : 'warn';
        const detail = x.names.length ? `<div class="small">${x.names.map((n) => `<span class="mn ${n.has ? 'has' : n.off ? '' : 'off'}">${esc(n.n)}</span>`).join(' ')}</div>` : '';
        const tail = x.st === 'na' ? ' · 이 학교 편성표에 없는 과목이 있어요 (공동교육과정·온라인학교로 들을 수 있는지 학교에 물어보세요)' : '';
        return `<li class="${cls}">${mark} ${esc(x.r.label)} <b>${x.got}/${x.r.n}</b>${tail}${detail}</li>`;
      }).join('')}</ul>${rep.p.note ? `<p class="muted small">${esc(rep.p.note)}</p>` : ''}<p class="muted small">출처: ${esc(rep.p.src)}. 대학 발표가 바뀔 수 있으니 대학 입학처 공지로 꼭 확인하세요.</p>`;
    } else h += `<p class="muted small">대학이 발표한 전공 연계 권장 과목을 내 선택이 채우는지 확인해요. 파란 글씨는 이미 고른 과목, 회색 줄은 이 학교에 없는 과목이에요.</p>`;
    const left = data.groups.reduce((a, g) => a + Math.max(0, g.pick - picks[g.id].size), 0);
    h += `<div class="fillbox">${left ? `<button type="button" id="btnFill" class="btn">${rep ? '추천 조합으로 채우기' : '빈 칸 자동으로 채우기'}</button> <span class="muted small">남은 ${left}과목을 ${rep ? '이 계열 권장 과목 위주로, ' : ''}졸업 요건에 맞게 골라 드려요. 이미 고른 과목은 그대로 둬요.</span>` : ''}${undoPicks ? ` <button type="button" id="btnUndoFill" class="btn ghost">채우기 전으로 되돌리기</button>` : ''}</div>`;
    box.innerHTML = h;
    $('#majorSel').onchange = (e) => { majorId = e.target.value; LS.set('sim:major', majorId); renderSide(evaluate()); };
    const bf = $('#btnFill'); if (bf) bf.onclick = autoFill;
    const bu = $('#btnUndoFill'); if (bu) bu.onclick = () => { if (!undoPicks) return; applyState(undoPicks.p, undoPicks.a); undoPicks = null; save(); renderAll(); toast('채우기 전 선택으로 되돌렸어요'); };
  }

  // ---------- 추천 조합 자동 채우기 ----------
  const snapState = () => { const o = {}; Object.keys(picks).forEach((g) => (o[g] = [...picks[g]])); return { p: o, a: [...alt] }; };
  function applyState(p, a) {
    picks = {}; data.groups.forEach((g) => (picks[g.id] = new Set(((p || {})[g.id] || []).filter((i) => i < g.options.length))));
    alt = new Set((a || []).filter((i) => data.fixed[i] && data.fixed[i].altSemesters));
  }
  function autoFill() {
    if (data.groups.some((g) => picks[g.id].size > g.pick)) { toast('정해진 개수보다 많이 고른 학기가 있어요. 먼저 줄여 주세요.'); return; }
    if (analyze(picks)) { toast('지금 고른 과목으로는 졸업 요건을 맞출 수 없어요. ⚠ 안내를 보고 고른 과목을 먼저 바꿔 주세요.'); return; }
    const before = snapState();
    const pk = {}; Object.keys(picks).forEach((x) => (pk[x] = new Set(picks[x])));
    const preset = majors.presets.find((x) => x.id === majorId);
    const chosen = () => data.fixed.map((f, i) => ({ ...f, sem: fixedSem(f, i) })).concat(...data.groups.map((g) => [...pk[g.id]].map((i) => ({ ...g.options[i], sem: g.semester }))));
    let added = 0, stuck = null;
    for (const g of data.groups) {
      while (pk[g.id].size < g.pick) {
        const list = chosen(); const used = new Set(list.map((x) => key(x.name)));
        const need = preset ? preset.reqs.filter((r) => (r.group ? list.filter((x) => x.group === r.group).length : r.of.filter((n) => used.has(key(n))).length) < r.n) : [];
        const perGroup = {}; list.forEach((x) => { if (!x.fixed) perGroup[x.group] = (perGroup[x.group] || 0) + 1; });
        const taken = {}; list.forEach((x) => { const i = SEMS.indexOf(x.sem); const k = key(x.name); if (!(k in taken) || i < taken[k]) taken[k] = i; });
        const score = (o) => {
          let sc = 0;
          need.forEach((r) => { if (r.group ? o.group === r.group : r.of.some((n) => key(n) === key(o.name))) sc += 10; });
          if (isRemote(o)) sc -= 6;
          if (badgesOf(o).some((b) => b[1] === 'b-sp')) sc -= 2;
          const pre = hints[o.name]; if (pre && !pre.some((q) => key(q) in taken && taken[key(q)] < SEMS.indexOf(g.semester))) sc -= 3;
          sc -= (perGroup[o.group] || 0) * 0.5;
          return sc;
        };
        const cand = g.options.map((o, i) => ({ o, i, sc: 0 })).filter(({ o, i }) => !pk[g.id].has(i) && !used.has(key(o.name)) && !(hideRemote && isRemote(o)));
        cand.forEach((c) => (c.sc = score(c.o)));
        cand.sort((a, b) => b.sc - a.sc || a.i - b.i);
        let ok = false;
        for (const c of cand) { pk[g.id].add(c.i); if (!analyze(pk)) { ok = true; added++; break; } pk[g.id].delete(c.i); }
        if (!ok) { stuck = g; break; }
      }
      if (stuck) break;
    }
    picks = pk; undoPicks = added ? before : null; save(); renderAll();
    if (stuck) toast(`${SEM_LABEL(stuck.semester)} 묶음에서 졸업 요건에 맞는 과목을 찾지 못했어요. 채운 ${added}과목을 확인해 주세요.`);
    else toast(added ? `${added}과목을 채웠어요. 마음에 안 드는 과목은 빼고 다른 과목으로 바꿔 보세요.` : '채울 빈 칸이 없어요.');
  }

  // ---------- A안·B안 저장과 비교 ----------
  const SLOTS = ['A', 'B', 'C'];
  const slotKey = () => 'sim:slots:' + data.id;
  const getSlots = () => LS.get(slotKey(), {}) || {};
  function renderSlots() {
    const box = $('#slotsBox'); if (!box || !data) return;
    const sl = getSlots();
    const need = data.groups.reduce((a, g) => a + g.pick, 0);
    const cnt = (x) => Object.values(x.p || {}).reduce((a, v) => a + v.length, 0);
    const tm = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
    const open = slotOpen === null ? SLOTS.some((n) => sl[n]) : slotOpen;
    box.innerHTML = `<details ${open ? 'open' : ''}><summary class="small"><b>여러 안 저장해 비교하기</b></summary><div class="slotlist">${SLOTS.map((n) => `<div class="slot"><b>${n}안</b><span class="muted small">${sl[n] ? `${tm(sl[n].t)} · ${cnt(sl[n])}/${need}과목` : '비어 있음'}</span><span class="sbtn"><button type="button" class="lnk" data-ss="${n}">${sl[n] ? '덮어쓰기' : '지금 선택 저장'}</button>${sl[n] ? ` <button type="button" class="lnk" data-sl="${n}">불러오기</button> <button type="button" class="lnk del" data-sd="${n}" aria-label="${n}안 지우기">✕</button>` : ''}</span></div>`).join('')}
      <button type="button" class="btn ghost" id="slotCmp" ${Object.keys(sl).filter((n) => SLOTS.includes(n)).length ? '' : 'disabled'}>저장한 안 나란히 비교</button></div></details>`;
    const sm = box.querySelector('summary'); sm.onclick = () => (slotOpen = !sm.parentNode.open);
    box.querySelectorAll('[data-ss]').forEach((b) => (b.onclick = () => { const s2 = getSlots(); s2[b.dataset.ss] = { ...snapState(), t: Date.now() }; LS.set(slotKey(), s2); renderSlots(); toast(`${b.dataset.ss}안에 지금 선택을 저장했어요`); }));
    box.querySelectorAll('[data-sl]').forEach((b) => (b.onclick = () => { const x = getSlots()[b.dataset.sl]; if (!x) return; applyState(x.p, x.a); undoPicks = null; save(); renderAll(); toast(`${b.dataset.sl}안을 불러왔어요`); }));
    box.querySelectorAll('[data-sd]').forEach((b) => (b.onclick = () => { const s2 = getSlots(); delete s2[b.dataset.sd]; LS.set(slotKey(), s2); renderSlots(); }));
    $('#slotCmp').onclick = openSlotCompare;
  }
  function withState(st, fn) { const sp = picks, sa = alt; applyState(st.p, st.a); try { return fn(); } finally { picks = sp; alt = sa; } }
  function openSlotCompare() {
    const sl = getSlots();
    const cols = [{ n: '지금 화면', st: snapState() }].concat(SLOTS.filter((n) => sl[n]).map((n) => ({ n: n + '안', st: sl[n] })));
    const res = cols.map((c) => withState(c.st, () => { const ev = evaluate(); return { ev, es: evalStats(ev.list), mj: majorReport(ev.list), names: new Map(ev.list.filter((x) => !x.fixed).map((x) => [key(x.name), x])) }; }));
    const cell = (v, diff) => `<td class="${diff ? 'df' : ''}">${v}</td>`;
    const row = (label, vals) => { const diff = new Set(vals.map(String)).size > 1; return `<tr><th class="l">${label}</th>${vals.map((v) => cell(v, diff)).join('')}</tr>`; };
    let h = `<h3>저장한 안 비교 <span class="muted small">${esc(data.school)}</span></h3><p class="muted small">노란 칸은 안마다 다른 값이에요. 아래 표는 학교지정 과목을 뺀 선택과목만 비교해요.</p><div class="scroll"><table class="grid slotcmp"><thead><tr><th></th>${cols.map((c) => `<th>${esc(c.n)}</th>`).join('')}</tr></thead><tbody>`;
    h += row('상태', res.map((r) => (r.ev.errors ? `<span class="bad">문제 ${r.ev.errors}건</span>` : r.ev.allPicked ? '<span class="ok">요건 충족</span>' : '선택 중')));
    h += row('총 이수 학점', res.map((r) => r.ev.total));
    h += row('국·수·영 학점', res.map((r) => BASIC.reduce((a, g) => a + (r.ev.byG[g] || 0), 0)));
    GROUP_ORDER.filter((g) => res.some((r) => r.ev.byG[g])).forEach((g) => (h += row(esc(g), res.map((r) => r.ev.byG[g] || 0))));
    h += row('5등급 과목 수', res.map((r) => r.es.rank));
    h += row('절대평가 과목 수', res.map((r) => r.es.abs));
    if (res[0].mj) res[0].mj.rows.forEach((x, k) => (h += row('진로: ' + esc(x.r.label), res.map((r) => { const y = r.mj.rows[k]; return `${y.got}/${y.r.n}${y.st === 'ok' ? ' ✓' : ''}`; }))));
    SEMS.forEach((sem) => {
      const sets = res.map((r) => [...r.names.values()].filter((x) => x.sem === sem).map((x) => key(x.name)));
      const all = new Set(sets.flat()); const common = [...all].filter((k) => sets.every((st) => st.includes(k)));
      const diffs = res.map((r, i) => sets[i].filter((k) => !common.includes(k)).map((k) => r.names.get(k).name));
      if (!diffs.some((d) => d.length)) return;
      h += `<tr><th class="l">${SEM_LABEL(sem)}<div class="muted small">다른 과목</div></th>${diffs.map((d) => `<td class="df l">${d.map(esc).join('<br>') || '<span class="muted">–</span>'}</td>`).join('')}</tr>`;
    });
    h += `</tbody></table></div>${res[0].mj ? '' : '<p class="muted small">진로 권장 과목 점검에서 계열을 고르면 권장 과목 충족도도 함께 비교해요.</p>'}`;
    const d = $('#slotDlg'); d.querySelector('.sb').innerHTML = h;
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
  }

  // ---------- 학교 비교 ----------
  const cmpCache = {};
  function bindCompare() {
    const run = () => renderCompare();
    const ms = $('#cmpMajor');
    if (ms) { ms.innerHTML = '<option value="">고르지 않음</option>' + majors.presets.map((p) => `<option value="${esc(p.id)}">${esc(p.label)}</option>`).join(''); ms.value = majors.presets.some((p) => p.id === majorId) ? majorId : ''; }
    ['#cmpGroup', '#cmpQuery', '#cmpFixed', '#cmpMajor'].forEach((s) => { const el = $(s); if (el) el.addEventListener('input', run); });
    document.querySelector('.tabs button[data-tab="compare"]').addEventListener('click', run);
    ['#yearSelect', '#sidoSelect', '#guSelect'].forEach((id) => $(id).addEventListener('change', () => { if ($('#tab-compare').classList.contains('on')) run(); }));
  }
  async function renderCompare() {
    const box = $('#cmpTable'); if (!box) return;
    const year = +$('#yearSelect').value;
    const sido = $('#sidoSelect').value, gu = $('#guSelect').value;
    let list = schools.filter((x) => x.year === year && (x.region || '').startsWith(sido) && (!gu || (x.region || '').split(/\s+/).slice(1).join(' ') === gu) && !offSex(x)).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    $('#cmpTitle').textContent = `${year}학년도 입학생 · ${sido} ${gu || ''} · ${list.length}개 학교${sex ? ` (${OFF_LABEL[sex]} 제외)` : ''}`.replace(/\s+/g, ' ');
    if (list.length < 2) { box.innerHTML = '<p class="muted">같은 입학년도에 등록된 학교가 2곳 이상일 때 비교할 수 있어요.</p>'; return; }
    box.innerHTML = '<p class="muted">불러오는 중…</p>';
    let ds = await Promise.all(list.map(async (x) => cmpCache[x.id] || (cmpCache[x.id] = await (await fetch('data/' + x.id + '.json')).json())));
    const preset = majors.presets.find((p) => p.id === $('#cmpMajor').value);
    $('#cmpGroup').disabled = !!preset;
    const gsel = preset ? '' : $('#cmpGroup').value, q = key($('#cmpQuery').value.trim()), withFixed = $('#cmpFixed').checked;
    // 진로 계열을 고르면: 학교마다 권장 과목을 몇 개 여는지 세고, 많이 여는 학교부터 보여 준다
    let mjRows = null;
    if (preset) {
      const offered = ds.map((d) => { const m = new Map(); d.fixed.concat(...d.groups.map((g) => g.options)).forEach((o) => m.set(key(o.name), o)); return m; });
      mjRows = preset.reqs.map((r) => ({ r, per: offered.map((m) => (r.group ? [...m.values()].filter((o) => o.group === r.group && o.type !== '공통').length : r.of.filter((n) => m.has(key(n))).length)) }));
      const score = offered.map((_, si) => mjRows.reduce((a, x) => a + Math.min(x.per[si], x.r.group ? x.r.n : x.r.of.length) / (x.r.group ? x.r.n : x.r.of.length), 0));
      const ord = list.map((_, i) => i).sort((a, b) => score[b] - score[a] || list[a].name.localeCompare(list[b].name, 'ko'));
      list = ord.map((i) => list[i]); ds = ord.map((i) => ds[i]); mjRows.forEach((x) => (x.per = ord.map((i) => x.per[i])));
    }
    const mjNames = preset ? new Set(preset.reqs.flatMap((r) => (r.of || []).map(key))) : null;
    const mjGroups = preset ? preset.reqs.filter((r) => r.group).map((r) => r.group) : [];
    const subj = {}; // key → {name, group, type, cells: [..]}
    const TYPE_ORDER = ['공통', '일반', '진로', '융합'];
    ds.forEach((d, si) => {
      const put = (o, txt, kind) => {
        const k = key(o.name);
        const e = subj[k] || (subj[k] = { name: o.name, group: o.group, type: o.type, cells: ds.map(() => []) });
        e.cells[si].push({ txt, kind });
      };
      d.fixed.forEach((s) => put(s, (s.semesters[0] || '') + (s.altSemesters && s.altSemesters.length ? '/' + s.altSemesters[0] : ''), 'f'));
      d.groups.forEach((g) => g.options.forEach((o) => put(o, g.semester, 's')));
    });
    let rows = Object.values(subj).filter((e) => (!gsel || e.group === gsel) && (!q || key(e.name).includes(q)) && (withFixed || e.cells.some((c) => c.some((x) => x.kind === 's'))) && e.type !== '공통' && (!preset || mjNames.has(key(e.name)) || mjGroups.includes(e.group)));
    rows.sort((a, b) => (GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group)) || (TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type)) || a.name.localeCompare(b.name, 'ko'));
    let h = `<table class="grid cmp"><thead><tr><th class="l">과목</th>${list.map((x) => `<th><button type="button" class="lnk" data-go="${esc(x.id)}">${esc(x.name.replace(/고등학교$/, '고').replace(/여자고$/, '여고'))}</button></th>`).join('')}<th>개설</th></tr></thead><tbody>`;
    if (mjRows) mjRows.forEach((x) => {
      const tot = x.r.group ? null : x.r.of.length;
      h += `<tr class="mjrow"><td class="l"><b>${esc(x.r.label)}</b><div class="muted small">${x.r.group ? '개설 과목 수' : '권장 ' + tot + '과목 중 개설'}</div></td>${x.per.map((v) => `<td class="${v >= x.r.n ? 'ok' : 'no'}"><b>${v}</b>${tot ? '/' + tot : '과목'}</td>`).join('')}<td></td></tr>`;
    });
    rows.forEach((e) => {
      const n = e.cells.filter((c) => c.length).length;
      h += `<tr><td class="l"><span class="tag t-${esc(e.type)}">${esc(e.type)}</span> ${esc(e.name)} ${infoLink(e.name)}<div class="muted small">${esc(e.group)}</div></td>${e.cells.map((c) => `<td>${c.map((x) => `<span class="cc ${x.kind}">${x.kind === 'f' ? '지정 ' : ''}${esc(x.txt)}</span>`).join('<br>') || '<span class="muted">–</span>'}</td>`).join('')}<td><b>${n}</b></td></tr>`;
    });
    h += `</tbody></table>`;
    box.innerHTML = (preset ? `<p class="small mjnote"><b>${esc(preset.label)}</b> 권장 과목을 많이 여는 학교부터 왼쪽에 놓았어요. 초록 칸은 권장 기준만큼 과목을 여는 학교예요. <span class="muted">출처: ${esc(preset.src)}. 공동교육과정·온라인학교로 들을 수 있는 과목은 빠져 있어요.</span></p>` : '') + (rows.length ? h : '<p class="muted">조건에 맞는 과목이 없어요.</p>');
    fitTables();
    box.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', async () => { window.__pickSchool(b.dataset.go); await changeSchool(b.dataset.go); showTab('select'); }));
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
    const rk = e.target.closest('.rk');
    if (rk) { e.preventDefault(); e.stopPropagation(); toast('⚠ 이 과목을 고르면 졸업 요건을 맞출 수 없어요: ' + rk.dataset.risk); return; }
    const d = $('#infoDlg');
    if (e.target === d || (e.target.closest('.iclose') && e.target.closest('#infoDlg'))) d.close();
    const sd = $('#slotDlg');
    if (e.target === sd || (e.target.closest('.iclose') && e.target.closest('#slotDlg'))) sd.close();
  }, true);

  // ---------- 오류 제보 ----------
  let config = { contactEmail: '' };
  function reportBody() {
    return `[종류] ${$('#rpType').value}\n[학교] ${data ? data.school : ''} (${data && data.year ? data.year + '학년도 입학생' : ''})\n[내용]\n${$('#rpText').value}\n\n[페이지] ${location.href}\n[기기] ${navigator.userAgent}`;
  }
  function openReport(pre) {
    const mail = config.contactEmail;
    if (pre && pre.type) { $('#rpType').value = pre.type; $('#rpText').value = pre.text || ''; }
    $('#rpAddr').innerHTML = mail ? `받는 곳: <b>${esc(mail)}</b> (메일 앱이 열리지 않으면 주소로 직접 보내 주세요)` : '제보 받을 메일 주소를 준비 중입니다. 내용을 복사해 두세요.';
    $('#rpSend').hidden = !mail;
    $('#reportDlg').showModal();
  }
  function bindReport() {
    $('#btnReport').onclick = () => openReport();
    $('#footReport').onclick = (e) => { e.preventDefault(); openReport(); };
    $('#rpSend').onclick = (e) => {
      e.currentTarget.href = 'mailto:' + config.contactEmail + '?subject=' + encodeURIComponent('[선택과목 시뮬레이터 오류 제보] ' + (data ? data.school : '')) + '&body=' + encodeURIComponent(reportBody());
    };
    $('#rpCopy').onclick = async () => { try { await navigator.clipboard.writeText(reportBody()); $('#rpCopy').textContent = '복사했어요'; } catch (e) { $('#rpCopy').textContent = '복사 실패'; } setTimeout(() => ($('#rpCopy').textContent = '내용 복사'), 2000); };
    $('#reportDlg').addEventListener('click', (e) => { if (e.target.id === 'reportDlg' || e.target.closest('.iclose')) $('#reportDlg').close(); });
    $('#topReport').onclick = (e) => { e.preventDefault(); openReport(); };
    $('#reqMail').onclick = () => { const d = loadLocalSchool(); if (d) openReport({ type: '학교 추가 요청', text: uploadSummary(d) + '\n\n※ 메일을 보낼 때 올린 배당표 엑셀 파일을 꼭 첨부해 주세요.' }); };
    if (config.contactEmail) $('#topMail').innerHTML = `<a href="mailto:${esc(config.contactEmail)}">✉ ${esc(config.contactEmail)}</a>`;
    if (config.contactEmail) $('#footMail').innerHTML = ` 연락처: <a href="mailto:${esc(config.contactEmail)}">${esc(config.contactEmail)}</a>`;
  }

  // ---------- 탭 ----------
  function bindTabs() { document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab))); }
  function showTab(t) {
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    document.querySelectorAll('.tab').forEach((s) => s.classList.toggle('on', s.id === 'tab-' + t));
    window.scrollTo(0, 0); fitTables();
    const nav = document.querySelector('.tabs'), b = nav && nav.querySelector('button.on');
    if (b && nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: Math.max(0, b.offsetLeft - (nav.clientWidth - b.offsetWidth) / 2), behavior: 'smooth' });
  }

  // ---------- 업로드 ----------
  function loadLocalSchool() { try { return JSON.parse(localStorage.getItem('sim:localdata') || 'null'); } catch (e) { return null; } }
  function uploadSummary(d) {
    return `학교: ${d.school}\n입학년도: ${d.year ? d.year + '학년도 입학생' : '(적어 주세요)'}\n지역(시도·구): (적어 주세요)\n변환 결과: 학교지정 ${d.fixed.length}과목(${d.summary.fixedCredits}학점), 선택 묶음 ${d.groups.map((g) => `${SEM_LABEL(g.semester)} 택${g.pick}/${g.options.length}`).join(', ')}, 총 ${d.summary.totalCredits}학점${d.warnings && d.warnings.length ? '\n변환 경고: ' + d.warnings.join(' / ') : ''}`;
  }
  function showUploadReq(d) {
    const box = $('#uploadReq'); box.hidden = false;
    const repo = config.repo; const gh = $('#reqGh');
    gh.hidden = !repo;
    if (repo) gh.href = `https://github.com/${repo}/issues/new?template=school-request.yml&title=${encodeURIComponent('[학교 추가] ' + d.school)}&school=${encodeURIComponent(d.school)}&year=${encodeURIComponent(d.year || '')}&summary=${encodeURIComponent(uploadSummary(d))}`;
    $('#reqMail').hidden = !config.contactEmail;
  }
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
        showUploadReq(d);
        window.__pickSchool('local');
        try { localStorage.removeItem('sim:picks:local'); } catch (er) {}
        await changeSchool('local');
        toast(`✓ ${d.school} 배당표로 바꿨어요. 정식 등록을 원하면 전체 편성표 탭 아래에서 요청해 주세요.`);
        showTab('select');
      } catch (err) { log.textContent = '✕ 변환하지 못했습니다: ' + err.message + '\n서울시교육청 표준 학점 배당표 양식인지 확인해 주세요.'; }
    };
    rd.readAsArrayBuffer(f);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
