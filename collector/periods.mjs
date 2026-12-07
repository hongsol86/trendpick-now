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

export const LIVE_H = 3; // 실시간 = 최근 3시간 조회수 증가량
const H = 3600e3;

// 게시물 하나의 현재 조회수를 기간·실시간 저장소에 반영한다.
export function observe(state, cc, p, item, reaction, now) {
  const live = ((state.live ||= {})[`${cc}:${p}`] ||= {});
  const e0 = (live[item.id] ||= { s: [] });
  e0.m = item;
  e0.s.push([now, reaction]);
  // 3시간 전 기준점 하나만 남기고 그보다 오래된 기록은 버린다
  while (e0.s.length > 1 && e0.s[1][0] <= now - LIVE_H * H) e0.s.shift();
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

// 실시간 순위용 목록. raw = 최근 3시간 동안 늘어난 조회수
export function liveItems(state, cc, p, now) {
  const live = state.live?.[`${cc}:${p}`] || {};
  const out = [];
  for (const [id, e] of Object.entries(live)) {
    const last = e.s[e.s.length - 1];
    if (now - last[0] > LIVE_H * H) { delete live[id]; continue; } // 3시간 넘게 못 본 게시물
    const from = now - LIVE_H * H;
    let base;
    if (e.m.publishedAt >= from) base = 0; // 3시간 안에 올라온 게시물은 전부
    else if (e.s[0][0] <= from && e.s.length > 1) {
      // 3시간 전 시점 값을 앞뒤 기록으로 보간
      const [a, b] = [e.s[0], e.s[1]];
      base = b[0] > a[0] ? a[1] + ((from - a[0]) / (b[0] - a[0])) * (b[1] - a[1]) : a[1];
    } else {
      // 처음 본 지 3시간이 안 됐으면: 게시 시점(조회수 0)과 처음 본 시점을 선으로 이어 3시간 전 값을 추정한다.
      // (게시 직후 들어온 영상의 최근 3시간 증가가 0으로 잡혀 실시간 순위에서 빠지던 문제)
      const [t0, v0] = e.s[0];
      const pub = e.m.publishedAt;
      base = t0 > pub ? v0 * Math.max(0, (from - pub) / (t0 - pub)) : v0;
      base = Math.min(base, v0);
    }
    const gain = Math.max(0, Math.round(last[1] - base));
    out.push({ ...e.m, raw: gain, gain });
  }
  return out;
}
