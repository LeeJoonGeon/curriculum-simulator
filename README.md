# 고교 선택과목 시뮬레이터 (2027학년도 입학생)

학교별 **학점 배당표(서울시교육청 표준 양식, 2022 개정 교육과정)** 를 바탕으로
학생·학부모·교사가 2·3학년 선택과목을 미리 골라보는 정적 웹페이지입니다. (GitHub Pages)

## 기능
- 학교 선택 → 학기별 선택 묶음(택N)에서 과목 고르기
- 자동 점검: 택N 개수, 과목 중복, 기초 교과(국·수·영) 81학점 이하, 기술·가정/정보·제2외국어/한문·교양 16학점 이상, 교과(군)별 필수 이수 학점, 총 192학점
- 과목 순서 참고 안내(`site/data/hints.json`)
- 3년 이수표 + 인쇄/PDF, 선택 결과 링크 공유(URL에 저장), 기기 자동 저장
- 전체 편성표(교사용), 표준 양식 엑셀을 올려 이 기기에서만 미리보기

## 학교 추가
```bash
npm install
node tools/build-school.js "배당표.xlsx" <학교id> "학교이름"
```
`site/data/<학교id>.json`이 만들어지고 `site/data/schools.json`에 추가됩니다.

## 로컬 실행
```bash
cd site && python3 -m http.server 8000
```

## 배포
GitHub 저장소 Settings → Pages → Source: GitHub Actions (`.github/workflows/pages.yml`이 `site/` 폴더를 배포)
