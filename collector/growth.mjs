import { belongsTo } from './discover.mjs';
// '핫한 계정·채널': 최근 7일 동안 팔로워(구독자)가 가장 많이 늘어난 순.
// - 인스타그램: 추적 중인 계정을 조회할 때마다 팔로워 수 기록
// - 유튜브: 차트에 오른 영상의 채널 구독자 수를 6시간마다 기록
// 기록은 6시간에 1개, 8일치를 남기고 7일 전 값과 비교한다.

const H = 3600e3, D = 24 * H;
const WINDOW = 7 * D;
const KEEP = 8 * D;
const STEP = 6 * H;
const MAX_RANK = 200;

export function recordFollowers(st, followers, now) {
  if (!followers) return;
  const h = (st.fh ||= []);
  // 6시간 간격으로 점을 남기고, 맨 끝 점은 항상 최신 값으로 바꾼다
  const prev = h[h.length - 2];
  if (prev && now - prev[0] < STEP) h[h.length - 1] = [now, followers];
  else h.push([now, followers]);
  // 8일보다 오래된 기록은 가장 최근 것 하나만 남긴다 (7일 전 값 보간용)
  let i = 0;
  while (i + 1 < h.length && now - h[i + 1][0] > KEEP) i++;
  if (i > 0) h.splice(0, i);
}

function valueAt(h, t) {
  if (t <= h[0][0]) return h[0][1];
  for (let i = 0; i + 1 < h.length; i++) {
    const [t0, v0] = h[i], [t1, v1] = h[i + 1];
    if (t <= t1) return v0 + ((t - t0) / (t1 - t0)) * (v1 - v0);
  }
  return h[h.length - 1][1];
}

// seeds: { KR: [{u, cat}], ... } 형태. 나라별 순위와 기록 기간(일)을 돌려준다.
export function hotAccounts(state, seeds, cc, now) {
  const list = [];
  let minSpan = Infinity;
  for (const a of seeds[cc] || []) {
    const st = state.igAccounts?.[a.u];
    const h = st?.fh;
    if (!h?.length) continue;
    const from = now - WINDOW;
    const latest = h[h.length - 1][1];
    const span = Math.min(WINDOW, h[h.length - 1][0] - h[0][0]);
    minSpan = Math.min(minSpan, span);
    const gain = Math.round(latest - valueAt(h, Math.max(from, h[0][0])));
    list.push({
      u: a.u, name: st.name || a.u, avatar: st.avatar || null, cat: a.cat,
      followers: latest, gain, pct: latest - gain > 0 ? gain / (latest - gain) : 0,
      days: Math.round((span / D) * 10) / 10, url: `https://www.instagram.com/${a.u}/`,
    });
  }
  return { windowDays: 7, coveredDays: list.length ? Math.round((Math.min(minSpan, WINDOW) / D) * 10) / 10 : 0, ...ranked(list) };
}

function growth(h, now) {
  const from = now - WINDOW;
  const latest = h[h.length - 1][1];
  const span = Math.min(WINDOW, h[h.length - 1][0] - h[0][0]);
  const gain = Math.round(latest - valueAt(h, Math.max(from, h[0][0])));
  return { latest, span, gain, pct: latest - gain > 0 ? gain / (latest - gain) : 0 };
}

// 유튜브: 이 나라 채널(채널이 밝힌 국가·언어, 없으면 이 나라 검색·차트에서 발견). 구독자 비공개 채널은 뺀다.
export function hotChannels(state, cc, now) {
  const list = [];
  let maxSpan = 0;
  for (const [id, s] of Object.entries(state.ytSubs || {})) {
    if (!s.fh?.length || !s.n || !belongsTo(s, cc, now, WINDOW)) continue;
    const g = growth(s.fh, now);
    maxSpan = Math.max(maxSpan, g.span);
    list.push({
      id, u: s.handle || '', name: s.name || '', avatar: s.avatar || null, followers: g.latest, gain: g.gain, pct: g.pct,
      days: Math.round((g.span / D) * 10) / 10, // 이 채널 기록 기간(일). 1일 미만이면 화면에 '기록 중'
      url: s.handle ? `https://www.youtube.com/${s.handle}` : `https://www.youtube.com/channel/${id}`,
    });
  }
  return { windowDays: 7, coveredDays: Math.round((maxSpan / D) * 10) / 10, ...ranked(list) };
}

// 두 가지 순위: accounts = 7일 증가 순, byTotal = 전체 팔로워(구독자) 수 순. 각각 200위까지.
function ranked(list) {
  const pick = (cmp) => [...list].sort(cmp).slice(0, MAX_RANK).map((x, i) => ({ ...x, rank: i + 1 }));
  return {
    accounts: pick((x, y) => y.gain - x.gain || y.pct - x.pct),
    byTotal: pick((x, y) => y.followers - x.followers),
  };
}
