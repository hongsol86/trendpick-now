// 수집 설정. 숫자는 초기값이며 운영 데이터를 보고 조정한다.

export const COUNTRIES = ['KR', 'US', 'JP'];

// 유튜브 인기 차트: 전체(최대 200) + 카테고리별(각 50)
export const YT_CHART_PAGES = 4; // 50 x 4 = 200
export const YT_CATEGORIES = [10, 20, 1, 24, 25, 17, 22];

// 유튜브 카테고리 번호 -> 화면 카테고리 칩
export const YT_CAT_MAP = {
  10: '음악',
  24: '엔터', 23: '엔터', 1: '엔터',
  20: '게임',
  17: '스포츠',
  25: '뉴스',
  // 26(노하우·스타일)은 요리·생활팁이 대부분이라 '기타'로 둔다. 뷰티·패션은 채널 풀(yt-beauty-channels.json)로 채운다.
};

// 유튜브 댓글: 나라별 상위 몇 개 영상의 인기 댓글을 가져올지, 몇 시간마다 다시 가져올지
export const YT_COMMENTS_TOP = 30;
export const YT_COMMENTS_PER_VIDEO = 10;
export const YT_COMMENTS_REFRESH_H = 3;

// 뷰티·패션 채널 풀: 각 채널의 새 업로드를 몇 시간마다 확인할지 (실행마다 일부 채널씩 나눠서 확인)
export const YT_POOL_CHECK_H = 1;

export const CATEGORIES = ['음악', '엔터', '게임', '스포츠', '뉴스', '뷰티·패션', '기타'];

// 인스타그램 수집 켜기. 화면에서 숨겨 둔 동안은 꺼서 앱 차단 위험을 없앤다.
// 다시 켜려면 저장소 Variables에 IG_ENABLED=1 을 넣는다 (화면은 app.js의 SHOW_IG도 함께 true로).
export const IG_ENABLED = process.env.IG_ENABLED === '1';

// 유튜브 API 하루 한도 (태평양 시간 자정에 초기화). 남은 실행에 필요한 몫을 남겨 두고, 남는 만큼만 채널 찾기·구독자 갱신에 쓴다.
export const YT_QUOTA_DAILY = 9500; // 실제 한도 10,000에서 여유를 둔 값
export const YT_QUOTA_RUN_RESERVE = 70; // 실행 1번(차트·뷰티 채널·차트 채널 구독자)에 드는 대략의 유닛

// 인스타: 한 번 실행할 때 조회할 최대 계정 수 (15분마다 실행 → 시간당 약 4배)
export const IG_BUDGET_PER_RUN = Number(process.env.IG_BUDGET_PER_RUN || 30);
// 앱 사용량(x-app-usage call_count %)이 이 값을 넘으면 이번 실행의 인스타 조회를 멈춘다
export const IG_USAGE_STOP = 60;
export const IG_MEDIA_PER_ACCOUNT = 10;
export const GRAPH_VERSION = 'v24.0';

// 하이프 점수
export const FRESH_HOURS = { yt: 48, ig: 24 }; // 이 시간 이후부터 신선도 감소
export const FRESH_HALF_LIFE_H = 24;
export const MAX_AGE_H = { yt: 24 * 7, ig: 72 }; // 이보다 오래된 게시물은 순위에서 제외
// 순위 안정화: 최근 반응 속도를 이 시간 정도의 흐름으로 평균 낸다. 키우면 순위가 더 천천히 바뀐다.
export const VELOCITY_TAU_H = 3;
export const MIN_VIEWS_YT = 1000;
export const TOP_N = 200; // 전체 순위
export const CAT_TOP_N = 50; // 카테고리별 순위
export const HISTORY_HOURS = 24;
