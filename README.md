# payday-calc · 오토플로우 계산소

월급 실수령액·주휴수당·연말정산 환급을 계산하는 **무료 정적 웹 계산기**입니다.
외부 스크립트·CDN 없이 단일 HTML로 동작하며, 입력값은 서버로 전송되지 않습니다.

- 배포 주소: **https://qwd0315-create.github.io/payday-calc/**
- 운영: 오토플로우웍스 (AutoFlowWorks)

## 구성

| 파일 | 내용 |
| --- | --- |
| `index.html` | 계산기 3종 (실수령액 / 주휴수당·시급 / 연말정산 환급) |
| `guide-index.html` | 계산 가이드 허브 |
| `guide-netpay.html` | 실수령액 계산 방법 |
| `guide-weekly.html` | 주휴수당·최저임금 |
| `guide-yearend.html` | 연말정산 환급 |
| `about.html` | 사이트 소개·문의·제작 원칙 |
| `privacy.html` | 개인정보처리방침 (애드센스 필수 고지 포함) |
| `404.html` | 없는 페이지 안내 |
| `assets/style.css` | 안내 페이지 공용 스타일 |
| `robots.txt`, `sitemap.xml`, `ads.txt` | 크롤러·사이트맵·광고 안내 |

## 배포

GitHub Pages — `main` 브랜치 `/ (root)` 배포. `main`에 push하면 1~2분 뒤 자동 반영됩니다.

## 요율 갱신

매년 바뀌는 값(최저임금·4대보험 요율·연말정산 공제 한도)은 `index.html`의 `MIN_WAGE`, `RATES`,
`BASIC_DEDUCT`에서 수정합니다. 수정 후에는 계산 예시 값(월급 300만원 → 실수령액 2,644,800원)이
그대로인지 확인하세요.

> 계산 결과는 참고용 추정치입니다. 실제 공제·세액은 회사 정산과 개인별 공제 항목에 따라 달라질 수 있습니다.
