"""선택 과목 안내서(서울시교육청교육연구정보원) 텍스트 → site/data/guide.json
사용법: python3 tools/build-guide.py <안내서.txt> <출처 문구>"""
import json, re, sys, pathlib

src, source = sys.argv[1], sys.argv[2]
L = [l.rstrip('\r') for l in open(src, encoding='utf-8').read().split('\n')]
key = lambda s: re.sub(r'\s+', '', s)
heads = [i for i, l in enumerate(L) if l.strip() == '교과(군) 선택 유형']
markers = [(i, int(m.group(1)), int(m.group(2))) for i, l in enumerate(L)
           for m in [re.fullmatch(r'(\d{1,3}) (\d{1,3})', l.strip())] if m and int(m.group(2)) == int(m.group(1)) + 1]

def header(h):
    hdr = L[h + 1].strip()
    if hdr == '사회': hdr = '사회 ' + L[h + 2].strip().replace('(역사/도덕 포함) ', '')
    return re.match(r'(\S+) (일반|진로|융합) ?선택 ?(.*)$', hdr)

subj_heads = [h for h in heads if header(h)]
def is_tail(h):  # 국·수·영: 제목이 페이지 내용 뒤에 옴
    return any('이런 학생에게 추천해요' in x for x in L[h + 2:h + 5])

def page_of(h):
    mk = next((m for m in markers if m[0] > h), None)
    if not mk: return None
    between = [x for x in subj_heads if h < x < mk[0]]
    return mk[2] if not between else mk[1]

def grab(block, start, stop):
    out, on = [], False
    for l in block:
        if not on and re.search(start, l):
            on = True; l = re.split(start, l, maxsplit=1)[1]
        elif on and re.search(stop, l): break
        if on and l.strip(): out.append(l.strip())
    return re.sub(r'\s+', ' ', ' '.join(out)).strip()

subjects = {}
for n, h in enumerate(subj_heads):
    m = header(h)
    group, typ, name = m.group(1), m.group(2), m.group(3).strip()
    if is_tail(h):
        start = subj_heads[n - 1] + 1 if n else max(h - 130, 0)
        block = L[start:h + 1]
    else:
        end = subj_heads[n + 1] if n + 1 < len(subj_heads) else min(h + 130, len(L))
        block = L[h:end]
    one = grab(block, r'과목을 여는 한 줄:\s*', r'^• 주요 키워드')
    kw = grab(block, r'주요 키워드:\s*', r'^(편성 학점|무엇을|과목 프로필|\d~\d학점)')
    cr = next((l.strip() for l in block if re.fullmatch(r'\d~\d학점', l.strip())), '')
    ev = ''
    for k, l in enumerate(block):
        if l.startswith('원점수 성취도') and k + 1 < len(block):
            t = block[k + 1].split()
            if len(t) >= 3: ev = '성취도 ' + t[1] + (' · 석차등급 ' + t[2] if t[2] != '-' else ' · 석차등급 없음')
            break
    rec = []
    if is_tail(h):
        on = False
        for l in block:
            if l.startswith('관심 분야 주제 탐구'): on = True; continue
            if on:
                if l.startswith('•'): rec.append(l[1:].strip())
                else: break
    else:
        on = False
        for l in block:
            if '선배가 들려주는 심화 학습 활동' in l: on = True; rec = []; continue
            if '이런 학생에게 추천해요' in l: on = False; continue
            if on:
                if l.startswith('•'): rec.append(l[1:].strip())
                elif rec and l.strip(): rec[-1] += ' ' + l.strip()
    rec = [re.sub(r'\s+', ' ', r).strip() for r in rec]
    if not name: name = {'일반': '제2외국어', '진로': None, '융합': '제2외국어권 문화'}.get(typ)
    info = dict(name=name or '', group=group, type=typ, oneLine=one, keywords=kw, credits=cr, eval=ev, recommend=rec, page=page_of(h))
    subjects.setdefault('_list', []).append(info)

lst = subjects.pop('_list')
# 제2외국어/한문 블록: 순서대로 제2외국어(일반), 심화 제2외국어(진로), 제2외국어 회화(진로), 제2외국어권 문화(융합), 한문(일반), 한문 고전 읽기(진로)
fl = [x for x in lst if x['group'].startswith('제2외국어')]
names = ['제2외국어', '심화 제2외국어', '제2외국어 회화', '제2외국어권 문화', '한문', '한문 고전 읽기']
for x, nm in zip(fl, names): x['name'] = nm
out = {key(x['name']): x for x in lst if x['name']}
alias = {}
for lang, short in [('일본어', '일본'), ('중국어', '중국'), ('독일어', '독일'), ('프랑스어', '프랑스'), ('스페인어', '스페인'), ('러시아어', '러시아'), ('아랍어', '아랍'), ('베트남어', '베트남')]:
    alias[lang] = '제2외국어'; alias[lang + '회화'] = '제2외국어 회화'; alias['심화' + lang] = '심화 제2외국어'; alias[short + '문화'] = '제2외국어권 문화'
for a, t in alias.items():
    if key(t) in out: out[key(a)] = {**out[key(t)], 'name': a, 'aliasOf': t}

path = pathlib.Path(__file__).resolve().parent.parent / 'site' / 'data' / 'guide.json'
json.dump({'source': source, 'subjects': out}, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(lst), 'subjects /', len(out), 'keys')
for x in lst: print(x['name'], '|', x['page'], '|', len(x['recommend']), '|', x['oneLine'][:45], '|', (x['recommend'] or [''])[0][:40])
