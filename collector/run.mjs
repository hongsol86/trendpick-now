// 15분마다 실행되는 수집기.
// 1) 유튜브 차트와 인스타 시드 계정을 수집하고 2) 하이프 점수·순위를 계산해
// 3) 웹이 읽을 JSON(site/data)과 다음 실행에 쓸 상태(state/state.json)를 저장한다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COUNTRIES, IG_BUDGET_PER_RUN, SCORE_TAU_H, MAX_AGE_H, MIN_VIEWS_YT, TOP_N, HISTORY_HOURS, CATEGORIES,
} from './config.mjs';
import { fetchCountry, fetchSubscribers, ytUnits } from './youtube.mjs';
import { fetchAccount, igCalls, igUsage, igOverLimit } from './instagram.mjs';
import { hype, freshness, reactionYT, reactionIG, ema } from './score.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATE_FILE = process.env.STATE_FILE || path.join(ROOT, 'state/state.json');
const OUT_DIR = process.env.OUT_DIR || path.join(ROOT, 'site/data');
const SEEDS = JSON.parse(fs.readFileSync(path.join(ROOT, 'collector/ig-seeds.json'), 'utf8'));
const HOUR = 3600e3;
const now = Date.now();

const state = loadState();
const out = Object.fromEntries(COUNTRIES.map((cc) => [cc, { yt: [], ig: [] }]));
const errors = [];

// ---------- 유튜브 ----------
if (process.env.YT_API_KEY) {
  const ytByCountry = {};
  for (const cc of COUNTRIES) {
    try {
      ytByCountry[cc] = await fetchCountry(cc);
    } catch (e) {
      errors.push(`yt ${cc}: ${e.message}`);
      console.error(`[yt] ${cc}`, e.message);
    }
  }
  // 구독자 수: 하루 한 번만 갱신
  const stale = new Set();
  for (const vids of Object.values(ytByCountry))
    for (const v of vids) {
      const s = state.ytSubs[v.channelId];
      if (!s || now - s.t > 24 * HOUR) stale.add(v.channelId);
    }
  try {
    const subs = await fetchSubscribers([...stale].slice(0, 50 * 40));
    for (const [id, n] of Object.entries(subs)) state.ytSubs[id] = { n, t: now };
  } catch (e) {
    errors.push(`yt subs: ${e.message}`);
  }

  for (const [cc, vids] of Object.entries(ytByCountry)) {
    const prevMap = state.ytPrev[cc] || {};
    const nextMap = {};
    for (const v of vids) {
      const r = reactionYT(v);
      const h = hype({
        platform: 'yt', reaction: r, prev: prevMap[v.id], now,
        publishedAt: v.publishedAt, followers: state.ytSubs[v.channelId]?.n,
      });
      nextMap[v.id] = { t: now, r, v: h.vRecent };
      const ageH = (now - v.publishedAt) / HOUR;
      if (v.views < MIN_VIEWS_YT || ageH > MAX_AGE_H.yt) continue;
      out[cc].yt.push({ ...v, subs: state.ytSubs[v.channelId]?.n ?? null, raw: h.raw });
    }
    state.ytPrev[cc] = nextMap;
  }
}

// ---------- 인스타그램 ----------
if (process.env.IG_ACCESS_TOKEN && process.env.IG_USER_ID) {
  const accounts = [];
  for (const cc of COUNTRIES) for (const s of SEEDS[cc] || []) accounts.push({ ...s, cc });

  // 오래 안 본 계정, 최근 게시물이 있는(뜨거운) 계정을 먼저 조회한다.
  const due = accounts
    .map((a) => {
      const st = state.igAccounts[a.u] || {};
      if (st.blockedUntil && st.blockedUntil > now) return null;
      const since = st.lastFetched ? now - st.lastFetched : 1e12;
      if (since < 14 * 60e3) return null;
      return { a, prio: since * (st.hot ? 12 : 1) * (1 + Math.random() * 0.1) }; // 동점이면 나라가 섞이도록 약간 무작위
    })
    .filter(Boolean)
    .sort((x, y) => y.prio - x.prio)
    .slice(0, IG_BUDGET_PER_RUN);

  for (const { a } of due) {
    if (igOverLimit()) {
      console.warn(`[ig] usage ${igUsage()}% — stopping for this run`);
      break;
    }
    const st = (state.igAccounts[a.u] ||= {});
    try {
      const acc = await fetchAccount(a.u);
      st.lastFetched = now;
      st.fails = 0;
      st.name = acc.name;
      st.avatar = acc.avatar;
      st.followers = acc.followers;
      st.hot = acc.posts.some((p) => now - p.publishedAt < 48 * HOUR);
      for (const p of acc.posts) {
        if (now - p.publishedAt > MAX_AGE_H.ig * HOUR) continue;
        const old = state.igPosts[p.id];
        const r = reactionIG(p);
        const h = hype({
          platform: 'ig', reaction: r, prev: old?.snap, now,
          publishedAt: p.publishedAt, followers: acc.followers,
        });
        state.igPosts[p.id] = {
          ...p, cc: a.cc, cat: a.cat, author: acc.name, username: acc.username,
          followers: acc.followers, snap: { t: now, r, v: h.vRecent }, vRecent: h.vRecent, accel: h.accel,
        };
      }
    } catch (e) {
      st.fails = (st.fails || 0) + 1;
      st.lastFetched = now;
      if (st.fails >= 3) st.blockedUntil = now + 24 * HOUR;
      errors.push(`ig ${a.u}: ${e.message}`);
      console.warn(`[ig] ${a.u}: ${e.message}`);
    }
  }

  // 이번에 조회하지 않은 계정의 게시물도 마지막 속도와 현재 신선도로 점수를 다시 매긴다.
  for (const [id, p] of Object.entries(state.igPosts)) {
    const ageH = (now - p.publishedAt) / HOUR;
    if (ageH > MAX_AGE_H.ig) {
      delete state.igPosts[id];
      continue;
    }
    const raw =
      (Math.sqrt(p.vRecent) * p.accel * freshness('ig', ageH)) /
      Math.pow(Math.max(p.followers || 0, 1000), 0.15);
    const { snap, vRecent, accel, ...pub } = p;
    if (out[p.cc]) out[p.cc].ig.push({ ...pub, raw });
  }
}

// ---------- 순위·변동·추이 ----------
for (const cc of COUNTRIES) {
  for (const p of ['yt', 'ig']) {
    // 원점수를 몇 시간에 걸쳐 따라가는 평균 점수로 순위를 매긴다 (순위가 15분마다 크게 뒤집히지 않게).
    // 처음 등장한 게시물은 원점수의 절반에서 출발해 몇 시간에 걸쳐 올라온다 (첫 실행은 예외).
    const firstRun = !Object.keys(state.ranks[`${cc}:${p}:all`] || {}).length;
    for (const x of out[cc][p]) {
      const k = `${cc}:${p}:${x.id}`;
      const sm = state.smooth[k];
      x.raw = sm ? ema(sm.s, x.raw, (now - sm.t) / HOUR, SCORE_TAU_H) : firstRun ? x.raw : x.raw * 0.5;
      state.smooth[k] = { s: x.raw, t: now };
    }
    const list = out[cc][p].filter((x) => x.raw > 0).sort((a, b) => b.raw - a.raw).slice(0, TOP_N);
    const max = list[0]?.raw || 1;
    const prevAll = state.ranks[`${cc}:${p}:all`];
    list.forEach((x, i) => {
      x.score = Math.max(1, Math.round((100 * x.raw) / max));
      x.rank = i + 1;
      const pr = prevAll?.[x.id];
      x.delta = pr ? pr - x.rank : null;
      x.isNew = !!prevAll && Object.keys(prevAll).length > 0 && !pr;
    });
    // 카테고리 안에서의 순위와 변동
    for (const cat of CATEGORIES) {
      const prevCat = state.ranks[`${cc}:${p}:${cat}`];
      const inCat = list.filter((x) => x.cat === cat);
      inCat.forEach((x, i) => {
        x.crank = i + 1;
        const pr = prevCat?.[x.id];
        x.cdelta = pr ? pr - x.crank : null;
        x.cnew = !!prevCat && Object.keys(prevCat).length > 0 && !pr;
      });
      state.ranks[`${cc}:${p}:${cat}`] = Object.fromEntries(inCat.map((x) => [x.id, x.crank]));
    }
    state.ranks[`${cc}:${p}:all`] = Object.fromEntries(list.map((x) => [x.id, x.rank]));
    for (const x of list) {
      const k = `${cc}:${p}:${x.id}`;
      (state.hist[k] ||= []).push([Math.round(now / 1000), x.score, x.rank]);
    }
    out[cc][p] = list.map(({ raw, channelId, ...x }) => x);
  }
}
for (const [k, sm] of Object.entries(state.smooth)) if (now - sm.t > 48 * HOUR) delete state.smooth[k];
const cutoff = now / 1000 - HISTORY_HOURS * 3600;
for (const [k, h] of Object.entries(state.hist)) {
  const kept = h.filter((e) => e[0] >= cutoff);
  if (kept.length) state.hist[k] = kept;
  else delete state.hist[k];
}

// ---------- 저장 ----------
state.lastRun = now;
fs.mkdirSync(OUT_DIR, { recursive: true });
const meta = {
  updatedAt: now,
  countries: COUNTRIES,
  ytUnits: ytUnits(),
  igCalls: igCalls(),
  igUsage: igUsage(),
  errors: errors.length,
};
for (const cc of COUNTRIES) {
  writeJSON(path.join(OUT_DIR, `${cc}.json`), { updatedAt: now, ...out[cc] });
  const hist = {};
  for (const p of ['yt', 'ig'])
    for (const x of out[cc][p]) hist[`${p}:${x.id}`] = state.hist[`${cc}:${p}:${x.id}`];
  writeJSON(path.join(OUT_DIR, `hist-${cc}.json`), hist);
}
writeJSON(path.join(OUT_DIR, 'meta.json'), meta);
fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
writeJSON(STATE_FILE, state);

console.log(
  `done: yt ${COUNTRIES.map((cc) => `${cc}=${out[cc].yt.length}`).join(' ')} | ` +
    `ig ${COUNTRIES.map((cc) => `${cc}=${out[cc].ig.length}`).join(' ')} | ` +
    `yt units ${ytUnits()}, ig calls ${igCalls()} (usage ${igUsage()}%), errors ${errors.length}`,
);

function loadState() {
  const empty = { v: 1, ytPrev: {}, ytSubs: {}, igAccounts: {}, igPosts: {}, ranks: {}, hist: {}, smooth: {} };
  try {
    return { ...empty, ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) };
  } catch {
    console.log('no previous state — starting fresh');
    return empty;
  }
}

function writeJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data));
}
