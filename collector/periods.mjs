// 기간별 순위. API를 더 부르지 않고, 15분마다 보는 조회수를 게시물별로 쌓아서 계산한다.
// 모든 기간은 "지금부터 거꾸로" 재는 이동 구간이다.
//   실시간(live) = 최근 3시간, 오늘(day) = 최근 24시간, 이번 주(week) = 최근 7일, 이번 달(month) = 최근 30일
// 점수 = 그 구간 동안 늘어난 조회수.
//   - 구간 안에 올라온 게시물: 올라온 뒤 받은 조회수 전체
//   - 구간 시작 시점의 조회수: 앞뒤 기록을 이어서(보간) 구한다
//   - 처음 본 시점이 구간 시작보다 늦으면: 게시 시점(조회수 0)과 처음 본 시점을 선으로 이어 추정한다

const H = 3600e3, D = 24 * H;
export const LIVE_H = 3;
export const WINDOWS = { live: LIVE_H * H, day: D, week: 7 * D, month: 30 * D };
export const PERIODS = ['day', 'week', 'month']; // 파일로 따로 내보내는 기간(실시간은 기본 파일)

// 기록 솎아내기: 오래된 기록일수록 듬성듬성 남겨 저장 용량을 줄인다. [이 나이까지, 이 간격마다 1개]
const TIERS = [
  [LIVE_H * H, 0], // 최근 3시간: 모두 (15분마다)
  [26 * H, H], // 26시간까지: 1시간에 1개
  [8 * D, 6 * H], // 8일까지: 6시간에 1개
  [31 * D, D], // 31일까지: 하루 1개
];
const KEEP_D = 31 * D; // 이보다 오래 못 본 게시물은 지운다
const MAX_ITEMS = 4000; // 나라·플랫폼별 보관 상한 (넘으면 30일 증가량이 작은 것부터 지운다)

function thin(s, now) {
  const out = [];
  let anchor = null; // 31일보다 오래된 기록 중 가장 최근 것 하나 (30일 구간 시작점 보간용)
  let lastBucket = null;
  for (const pt of s) {
    const age = now - pt[0];
    const tier = TIERS.find(([maxAge]) => age <= maxAge);
    if (!tier) { anchor = pt; continue; }
    const step = tier[1];
    if (!step) { out.push(pt); lastBucket = null; continue; }
    const bucket = `${step}:${Math.floor(pt[0] / step)}`;
    if (bucket !== lastBucket) { out.push(pt); lastBucket = bucket; }
  }
  if (anchor) out.unshift(anchor);
  return out;
}

// 게시물 하나의 현재 조회수를 기록한다.
export function observe(state, cc, p, item, reaction, now) {
  const store = ((state.live ||= {})[`${cc}:${p}`] ||= {});
  const e = (store[item.id] ||= { s: [] });
  e.m = item;
  const last = e.s[e.s.length - 1];
  if (!last || last[0] !== now) e.s.push([now, Math.round(reaction)]);
  e.s = thin(e.s, now);
}

// 구간 시작 시점(from)의 조회수
function baseAt(e, from) {
  const s = e.s;
  const pub = e.m.publishedAt;
  if (pub >= from) return 0; // 구간 안에 올라온 게시물
  if (s[0][0] <= from) {
    // from 바로 앞뒤 기록을 찾아 보간
    let i = 0;
    while (i + 1 < s.length && s[i + 1][0] <= from) i++;
    const a = s[i], b = s[i + 1];
    if (!b) return a[1];
    return b[0] > a[0] ? a[1] + ((from - a[0]) / (b[0] - a[0])) * (b[1] - a[1]) : a[1];
  }
  // 처음 본 시점이 구간 시작보다 늦다: 게시 시점(0) ~ 처음 본 시점을 선으로 이어 추정
  const [t0, v0] = s[0];
  return t0 > pub ? Math.min(v0, v0 * Math.max(0, (from - pub) / (t0 - pub))) : v0;
}

// 기간별 순위용 목록. raw = 구간 동안 늘어난 조회수
export function windowItems(state, cc, p, per, now) {
  const store = state.live?.[`${cc}:${p}`] || {};
  const W = WINDOWS[per];
  const from = now - W;
  const out = [];
  for (const e of Object.values(store)) {
    const last = e.s[e.s.length - 1];
    if (last[0] < from) continue; // 구간 안에서 한 번도 못 본 게시물
    // 실시간은 지금도 차트에 보이는 게시물만 (3시간 넘게 못 봤으면 빠진다)
    // 증가분은 0 이상, 그리고 현재 조회수를 넘을 수 없다 (라이브·조회수 보정으로 조회수가 줄어든 경우)
    const gain = Math.max(0, Math.min(Math.round(last[1] - baseAt(e, from)), e.m.views ?? Infinity));
    out.push({ ...e.m, raw: gain, gain });
  }
  return out;
}

export const liveItems = (state, cc, p, now) => windowItems(state, cc, p, 'live', now);
export const periodItems = (state, cc, p, per, now) => windowItems(state, cc, p, per, now);

// 오래된 기록 정리: 31일 넘게 못 본 게시물 삭제, 너무 많으면 30일 증가량이 작은 것부터 삭제
export function pruneLive(state, now) {
  for (const store of Object.values(state.live || {})) {
    for (const [id, e] of Object.entries(store)) {
      if (now - e.s[e.s.length - 1][0] > KEEP_D) delete store[id];
    }
    const ids = Object.keys(store);
    if (ids.length > MAX_ITEMS) {
      const from = now - WINDOWS.month;
      const g = (id) => store[id].s[store[id].s.length - 1][1] - baseAt(store[id], from);
      ids.sort((a, b) => g(b) - g(a));
      for (const id of ids.slice(MAX_ITEMS)) delete store[id];
    }
  }
}

// 한 번만: 예전 방식(오늘 0시·월요일 0시·1일 0시 기준값)을 기록 앞부분에 넣어 이동 구간 계산에 쓴다.
// 기록이 있는 게시물(최근 3시간 안에 본 것)과 오늘 본 게시물만 옮긴다. 오늘 못 본 게시물은 언제 마지막으로
// 봤는지 알 수 없어서 옮기지 않는다.
export function migrateFromCalendarPeriods(state, now) {
  if (state.rollingWindows20261208) return;
  const lastRun = state.lastRun || now;
  for (const [sk, store] of Object.entries(state.periods || {})) {
    const [cc, p, per] = sk.split(':');
    const live = ((state.live ||= {})[`${cc}:${p}`] ||= {});
    for (const [id, it] of Object.entries(store.items || {})) {
      let e = live[id];
      if (!e) {
        if (per !== 'day') continue;
        e = live[id] = { s: [[lastRun, it.r]], m: it.m }; // 오늘 본 값: 마지막 실행 시각으로 둔다
      }
      if (it.b && it.m.publishedAt < store.start && !e.s.some((pt) => pt[0] === store.start)) {
        e.s.push([store.start, it.b]); // 기간 시작(오늘 0시·월요일 0시·1일 0시) 시점 값
      }
      e.s.sort((a, b) => a[0] - b[0]);
    }
  }
  state.periods = {};
  state.rollingWindows20261208 = true;
}
