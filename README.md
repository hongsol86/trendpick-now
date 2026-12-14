# 킬리차트 (Killi Chart)

(이전 이름: 트렌드픽 나우)

한국·미국·일본에서 지금 가장 빠르게 뜨는 유튜브 영상과 인스타그램 게시물을 15분마다 순위로 보여주는 모바일웹 (1단계 MVP).

## 구조

- `collector/` — 15분마다 실행되는 수집기 (Node 22, 외부 패키지 없음)
  - `youtube.mjs` 국가별 인기 차트(전체 200 + 카테고리별 50) 수집
  - `instagram.mjs` Business Discovery로 시드 계정(`ig-seeds.json`)의 최근 게시물 수집
  - `score.mjs` 하이프 점수 계산, `config.mjs` 조정 가능한 숫자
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

## 하이프 점수 (초기값)

`√(최근 시간당 반응 증가) × 가속도(0.3~4) × 신선도 ÷ 계정규모^0.15`, 플랫폼별로 따로 0~100 정규화.
반응: 유튜브 = 조회수 + 좋아요×5 + 댓글×10, 릴스 = 조회수 + 좋아요×5 + 댓글×15, 사진 = (좋아요 + 댓글×3)×10.

순위 안정화: 최근 속도는 약 3시간 흐름으로 평균(`config.mjs`의 `VELOCITY_TAU_H`). 숫자를 키우면 순위가 더 천천히 바뀐다.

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
| `select_format` | 전체/쇼츠/일반 영상 | format, country |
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
