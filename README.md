# 킬리차트 (Killi Chart)

(이전 이름: 트렌드픽 나우)

한국·미국·일본에서 지금 가장 빠르게 뜨는 유튜브 영상과 인스타그램 게시물을 15분마다 순위로 보여주는 모바일웹 (1단계 MVP).

## 구조

- `collector/` — 15분마다 실행되는 수집기 (Node 22, 외부 패키지 없음)
  - `youtube.mjs` 국가별 인기 차트(전체 200 + 카테고리별 50) 수집
  - `instagram.mjs` Business Discovery로 시드 계정(`ig-seeds.json`)의 최근 게시물 수집
  - `periods.mjs` 기간별 조회수 증가량(순위 기준) 계산, `locale.mjs` 한국·일본 영상 판별
  - `score.mjs` 예전 하이프 점수 계산 (지금 순위에는 쓰지 않음), `config.mjs` 조정 가능한 숫자
  - `run.mjs` 전체 실행 → `site/data/*.json` 생성, 상태는 `state/state.json`
- `site/` — 정적 모바일웹 (빌드 과정 없음). `index.html` 순위, `item.html` 상세
- `.github/workflows/collect.yml` — GitHub Actions가 15분마다 수집하고 GitHub Pages에 배포

## 필요한 비밀값 (GitHub → Settings → Secrets and variables → Actions)

| 이름 | 내용 |
| --- | --- |
| `YT_API_KEY` | YouTube Data API 키 |
| `IG_ACCESS_TOKEN` | 인스타 장기 토큰 (60일마다 갱신 필요) |
| `IG_USER_ID` | 우리 인스타 프로페셔널 계정 ID |

## 로컬에서 돌려보기

```bash
export YT_API_KEY=... IG_ACCESS_TOKEN=... IG_USER_ID=...
node collector/run.mjs           # site/data 생성
cd site && python3 -m http.server 8080
```

## 순위 계산 방식

선택한 기간 동안 **늘어난 조회수**가 많은 순서다. 좋아요, 댓글, 채널 크기는 순위에 넣지 않는다. 계산은 `collector/periods.mjs`, 순위 매기기는 `collector/run.mjs`의 `rank`.

- 기간: 최근 3시간, 24시간, 7일, 30일. 모두 지금부터 거꾸로 재는 이동 구간이다.
- 예) 3시간 전 10만 회였던 영상이 지금 13만 회면 3시간 순위에서는 3만으로 계산한다.
- 기간 안에 올라온 영상은 지금까지의 조회수 전체가 증가량이다.
- 기간이 시작된 뒤에 처음 수집한 영상은 게시 시점(0회)과 처음 수집한 시점 사이를 직선으로 이어 시작 조회수를 추정한다.
- 한국·일본은 그 나라 영상으로 판별된 것만 넣고(언어, 제목·채널 이름의 글자, 채널 국가 등. `collector/locale.mjs`), 미국은 거르지 않는다. 유튜브 조회수가 전 세계 합계라서 해외 대형 영상이 순위를 차지하는 것을 막기 위해서다.
- 전체는 200위, 카테고리별은 50위까지(`config.mjs`의 `TOP_N`, `CAT_TOP_N`).

## 방문·클릭 기록 (Google Analytics 4)

저장소 Variables에 `GA_MEASUREMENT_ID`(예: `G-ABC123XYZ`)를 넣으면 켜진다. 코드는 `site/analytics.js`.

- 자동 수집: 일별 방문자, 페이지뷰, 유입 경로(참조 사이트·utm 꼬리표), 기기, 국가
- 홍보 링크에는 utm 꼬리표를 붙인다. 예) `https://killichart.com/?utm_source=youtube&utm_medium=shorts&utm_campaign=1209`
- 모든 이벤트에 `app_mode`(home_screen / browser)가 붙는다

| 이벤트 | 언제 | 값 |
| --- | --- | --- |
| `select_item` | 순위 카드 → 상세 | rank, position, country, period, category, item_id |
| `open_original` | 상세 썸네일 → 유튜브 | platform, country, item_id |
| `select_channel` | 채널 순위 카드 → 채널 상세 | rank, country, sort |
| `open_channel_youtube` | 채널 상세 → 유튜브 채널 | country |
| `select_period` | 기간 버튼 | period, country |
| `select_category` | 카테고리 칩 | category, country |
| `select_sort` | 채널 순위 기준 | sort, country |
| `select_platform` | 유튜브/인스타 탭 | platform, country |
| `select_country` | 국가 선택 | country, page |
| `share` | 공유 버튼 | page, country |
| `back_to_list` | 상세 → 순위 | country |
| `a2hs_click` / `a2hs_dismiss` / `app_installed` | 홈 화면 추가 카드 | page |
| `comments_more` | 댓글 더 보기 | |
| `pull_refresh` | 당겨서 새로고침 | country |
| `open_privacy` | 개인정보처리방침 링크 | page |

광고 클릭은 Google iframe 안이라 잴 수 없다 → AdSense 보고서에서 확인.

## 운영 안전장치

- **유튜브 하루 한도:** `collector/config.mjs`의 `YT_QUOTA_DAILY`(9,500). 남은 실행 몫을 남겨 두고 남는 만큼만 채널 찾기·구독자 갱신. 사용량은 `site/data/meta.json`의 `ytUnitsToday`, `ytUnitsYesterday`.
- **상태 백업:** 하루 한 번 `state-backup` 브랜치에 `state.json.gz`(최신 1개). 캐시가 지워지면 다음 실행이 여기서 복구.
- **인스타그램 수집:** 기본 꺼짐. 저장소 Variables `IG_ENABLED=1`이면 켜짐.
- **수집 지킴이:** `ops/cloudflare-worker.js`를 Cloudflare Worker로 배포하고 15분 예약 실행. 25분 넘게 갱신이 없으면 수집을 다시 시작.
- **문의 메일:** 저장소 Variables `CONTACT_EMAIL`이 있으면 서비스 소개 페이지에 표시.
