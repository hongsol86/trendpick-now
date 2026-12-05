// 기간별 순위(오늘·이번 주·이번 달). API를 더 부르지 않고, 15분마다 보는 숫자를 쌓아서 계산한다.
// 각 게시물의 "기간 시작 이후 늘어난 반응(조회수 등)"이 점수다.
//  - 기간 안에 올라온 게시물: 올라온 뒤 받은 반응 전체
//  - 기간 전에 올라온 게시물: 우리가 처음 본 시점부터 늘어난 만큼
// 기간 경계는 나라별 현지 시각(한국 KST, 일본 JST, 미국 동부 ET), 주는 월요일 시작.

export const PERIODS = ['day', 'week', 'month'];
export const TZ = { KR: 'Asia/Seoul', JP: 'Asia/Tokyo', US: 'America/New_York' };
const MAX_ITEMS = 2500; // 기간별·나라별·플랫폼별 보관 상한

// 현지 날짜를 보고 기간 이름(바뀌면 새로 시작)과 시작 시각을 구한다.
export function periodInfo(cc, per, now) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: TZ[cc], year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short',
    }).formatToParts(new Date(now)).map((x) => [x.type, x.value]),
  );
  const y = +parts.year, m = +parts.month, d = +parts.day;
  // 현지 자정까지 지난 시간(ms)
  const sinceMidnight = ((+parts.hour * 60 + +parts.minute) * 60 + +parts.second) * 1000 + (now % 1000);
  const todayStart = now - sinceMidnight;
  if (per === 'day') return { key: `${y}-${m}-${d}`, start: todayStart };
  if (per === 'month') return { key: `${y}-${m}`, start: todayStart - (d - 1) * 86400e3 };
  const dow = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 }[parts.weekday];
  const ws = new Date(Date.UTC(y, m - 1, d - dow));
  return { key: `${ws.getUTCFullYear()}-${ws.getUTCMonth() + 1}-${ws.getUTCDate()}w`, start: todayStart - dow * 86400e3 };
}

// 게시물 하나의 현재 반응량을 기간 저장소에 반영한다.
export function observe(state, cc, p, item, reaction, now) {
  for (const per of PERIODS) {
    const { key, start } = periodInfo(cc, per, now);
    const sk = `${cc}:${p}:${per}`;
    let store = state.periods[sk];
    if (!store || store.key !== key) store = state.periods[sk] = { key, start, items: {} };
    const e = store.items[item.id];
    if (e) {
      e.r = Math.max(e.r, reaction);
      e.m = item;
    } else if (item.publishedAt >= start) {
      store.items[item.id] = { b: 0, r: reaction, m: item };
    } else {
      store.items[item.id] = { b: reaction, r: reaction, m: item };
    }
  }
}

// 기간별 순위용 목록. raw = 기간 중 늘어난 반응량 그대로 (구독자·팔로워 보정 없음)
export function periodItems(state, cc, p, per) {
  const store = state.periods[`${cc}:${p}:${per}`];
  if (!store) return [];
  const ids = Object.keys(store.items);
  if (ids.length > MAX_ITEMS) {
    ids.sort((a, b) => (store.items[b].r - store.items[b].b) - (store.items[a].r - store.items[a].b));
    for (const id of ids.slice(MAX_ITEMS)) delete store.items[id];
  }
  return Object.values(store.items).map((e) => {
    const gain = e.r - e.b;
    return { ...e.m, raw: gain, gain };
  });
}
