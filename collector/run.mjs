// 15분마다 실행되는 수집기.
// 1) 유튜브 차트와 인스타 시드 계정을 수집하고 2) 하이프 점수·순위를 계산해
// 3) 웹이 읽을 JSON(site/data)과 다음 실행에 쓸 상태(state/state.json)를 저장한다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  COUNTRIES, IG_BUDGET_PER_RUN, MAX_AGE_H, MIN_VIEWS_YT, TOP_N, CAT_TOP_N, HISTORY_HOURS, CATEGORIES,
  YT_COMMENTS_TOP, YT_COMMENTS_PER_VIDEO, YT_COMMENTS_REFRESH_H, YT_POOL_CHECK_H,
  IG_ENABLED, YT_QUOTA_DAILY, YT_QUOTA_RUN_RESERVE,
} from './config.mjs';
import { fetchCountry, fetchSubscribers, fetchComments, fetchRecentUploads, fetchVideos, ytUnits } from './youtube.mjs';
import { fetchAccount, igCalls, igUsage, igOverLimit } from './instagram.mjs';
import { recordFollowers, hotAccounts, hotChannels } from './growth.mjs';
import { seedChannels, crawlFeatured, discoverChannels, belongsTo } from './discover.mjs';
import { isLocal } from './locale.mjs';
import { hype, freshness, reactionYT, reactionIG } from './score.mjs';
import { PERIODS, WINDOWS, observe, periodItems, liveItems, pruneLive, migrateFromCalendarPeriods } from './periods.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATE_FILE = process.env.STATE_FILE || path.join(ROOT, 'state/state.json');
const OUT_DIR = process.env.OUT_DIR || path.join(ROOT, 'site/data');
const SEEDS = JSON.parse(fs.readFileSync(path.join(ROOT, 'collector/ig-seeds.json'), 'utf8'));
const BEAUTY = JSON.parse(fs.readFileSync(path.join(ROOT, 'collector/yt-beauty-channels.json'), 'utf8'));
const HOUR = 3600e3;
const IG_DEFAULT_RATIO = 15; // 릴스가 없는 계정의 조회수÷좋아요 기본값
const now = Date.now();

const state = loadState();
// 2026-12-05: 앱 차단 때 계정별 실패로 잘못 막아 둔 것을 한 번 풀어 준다
// 2026-12-05: 순위 기준을 조회수로 바꾸면서 예전(반응 합산) 기간 기록을 초기화한다
if (!state.viewsOnly20261205) { state.periods = {}; state.ranks = {}; state.viewsOnly20261205 = true; }
if (!state.unblock20261205) {
  for (const st of Object.values(state.igAccounts)) { delete st.blockedUntil; st.fails = 0; }
  state.unblock20261205 = true;
}
// 2026-12-08: 기간을 달력 기준(오늘 0시·월요일·1일)에서 이동 구간(최근 24시간·7일·30일)으로 바꾼다
migrateFromCalendarPeriods(state, now);
delete state.hist; // 상세 화면 그래프를 없애면서 쓰지 않는 기록
delete state.kw; // 검색어 탭을 없애면서 쓰지 않는 기록
// ---------- 유튜브 하루 사용량 ----------
// 한도는 태평양 시간 자정에 초기화된다. 오늘 쓴 양 + 남은 실행에 필요한 몫을 넘지 않는 만큼만 추가 작업을 한다.
const quota = (state.ytQuota ||= { day: '', used: 0 });
{
  const ptDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(now);
  if (quota.day !== ptDay) Object.assign(quota, { prevDay: quota.day, prevUsed: quota.used, day: ptDay, used: 0 });
}
const ptClock = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
const minsLeft = 24 * 60 - (Number(ptClock.slice(0, 2)) * 60 + Number(ptClock.slice(3, 5)));
const quotaSpare = () => YT_QUOTA_DAILY - quota.used - ytUnits() - Math.ceil(minsLeft / 15) * YT_QUOTA_RUN_RESERVE;

const chByName = new Map();
for (const [id, st] of Object.entries(state.ytSubs || {})) if (st.name && !chByName.has(st.name)) chByName.set(st.name, id);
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
  // 뷰티·패션 채널 풀: 채널마다 YT_POOL_CHECK_H 시간에 한 번 새 업로드를 확인하고,
  // 최근 7일 영상은 매 실행 통계를 갱신해 뷰티·패션 카테고리로 순위에 넣는다.
  for (const cc of COUNTRIES) {
    if (!ytByCountry[cc]) continue;
    const pool = (state.ytPool[cc] ||= { checked: {}, videos: {} });
    for (const ch of BEAUTY[cc] || []) {
      if (now - (pool.checked[ch.id] || 0) < YT_POOL_CHECK_H * HOUR * (0.9 + Math.random() * 0.2)) continue;
      try {
        for (const v of await fetchRecentUploads(ch.id)) pool.videos[v.id] = v.publishedAt;
        pool.checked[ch.id] = now;
      } catch (e) {
        errors.push(`yt pool ${ch.name}: ${e.message}`);
        pool.checked[ch.id] = now;
      }
    }
    for (const [id, t] of Object.entries(pool.videos)) if (now - t > MAX_AGE_H.yt * HOUR) delete pool.videos[id];
    const inChart = new Map(ytByCountry[cc].map((v) => [v.id, v]));
    for (const id of Object.keys(pool.videos)) if (inChart.has(id)) inChart.get(id).cat = '뷰티·패션';
    const need = Object.keys(pool.videos).filter((id) => !inChart.has(id));
    try {
      for (const v of await fetchVideos(need)) ytByCountry[cc].push({ ...v, cat: '뷰티·패션' });
    } catch (e) {
      errors.push(`yt pool videos ${cc}: ${e.message}`);
    }
  }

  // 채널 찾기: 나라별 구독자 순위용으로 검색해 모은다 (한 번에 1회, 하루 한도 안에서)
  try {
    const seeded = seedChannels(state, now);
    if (seeded) console.log(`[yt] seeded ${seeded} channels`);
    // 추천 채널 따라가기 (싸다: 채널 1개당 1유닛) → 남으면 검색 (비싸다: 1회 100유닛)
    if (quotaSpare() >= 60) {
      const c = await crawlFeatured(state, now, 20);
      console.log(`[yt] featured crawl: ${c.crawled} channels → ${c.added} new`);
    }
    if (quotaSpare() >= 100) await discoverChannels(state, now);
    else console.log(`[yt] discover skipped — quota spare ${quotaSpare()}`);
  } catch (e) {
    errors.push(`yt discover: ${e.message}`);
  }

  // 구독자 수 갱신 (채널 50개에 1유닛). 차트에 오른 채널은 6시간마다, 검색으로 모은 채널은 하루마다.
  // '핫한 채널' 순위용으로 기록도 쌓는다.
  const stale = new Set();
  for (const [cc, vids] of Object.entries(ytByCountry))
    for (const v of vids) {
      const s = (state.ytSubs[v.channelId] ||= {});
      (s.seen ||= {})[cc] = now; // 이 나라 차트에 마지막으로 보인 시각
      if (!s.t || now - s.t > 6 * HOUR) stale.add(v.channelId);
    }
  // 순위 대상(한국·미국·일본) 채널은 12시간마다, 처음 찾은 채널은 바로 한 번 조회한다.
  // 채널 50개에 1유닛이라 싸다: 실행마다 최소 4유닛(200개)은 쓰고, 여유가 있으면 12유닛까지.
  const CCS = ['KR', 'US', 'JP'];
  const inScope = (st) => CCS.some((cc) => belongsTo(st, cc, now, 8 * 24 * HOUR));
  const poolUnits = Math.max(4, Math.min(12, quotaSpare() - Math.ceil(stale.size / 50)));
  const pool = Object.entries(state.ytSubs)
    .filter(([id, st]) => st.found && !stale.has(id) && (!st.t || (inScope(st) && now - st.t > 12 * HOUR)))
    // 처음 찾은 채널 → 구독자 많은 채널 → 오래 갱신 안 된 채널 순
    .sort((a, b) => (!!a[1].t - !!b[1].t) || (b[1].n || 0) - (a[1].n || 0) || (a[1].t || 0) - (b[1].t || 0))
    .slice(0, 50 * poolUnits)
    .map(([id]) => id);
  for (const id of pool) stale.add(id);
  try {
    const subs = await fetchSubscribers([...stale].slice(0, 50 * 40));
    for (const [id, c] of Object.entries(subs)) {
      const s = (state.ytSubs[id] ||= {});
      Object.assign(s, c, { t: now });
      recordFollowers(s, c.n, now);
      // 차트에 오른 구독자 10만 이상 채널은 차트에서 빠져도 채널 순위에 계속 남긴다
      if (c.n >= 100000) for (const cc of Object.keys(s.seen || {})) (s.found ||= {})[cc] ||= now;
    }
  } catch (e) {
    errors.push(`yt subs: ${e.message}`);
  }
  // 지우기: 검색으로 모은 채널은 구독자 1만 미만이거나 없어진 채널만, 차트로만 들어온 채널은 8일 동안 안 보이면
  for (const [id, s] of Object.entries(state.ytSubs)) {
    const chartLast = Math.max(0, ...Object.values(s.seen || {}));
    const chartRecent = now - chartLast <= 8 * 24 * HOUR;
    if (s.found) {
      // 구독자 1만 미만이거나, 한 번 조회해 보니 한국·미국·일본 채널이 아니면 지운다
      if (s.t && !chartRecent && ((s.n || 0) < 10000 || !['KR', 'US', 'JP'].some((cc) => belongsTo(s, cc, now, 0)))) delete state.ytSubs[id];
    } else if (!chartRecent && now - (s.t || 0) > 8 * 24 * HOUR) delete state.ytSubs[id];
  }

  const foreign = {};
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
      // 한국·일본: 그 나라 말로 만든 영상만 순위에 넣는다 (조회수가 전 세계 합계라서, locale.mjs 참고)
      if (!isLocal(v, state.ytSubs[v.channelId], cc)) { foreign[cc] = (foreign[cc] || 0) + 1; continue; }
      if (v.views >= MIN_VIEWS_YT) {
        const { channelId, thumbLarge, ...m } = v;
        observe(state, cc, 'yt', { ...m, ch: channelId, thumbLarge, subs: state.ytSubs[v.channelId]?.n ?? null }, v.views, now);
      }
      const ageH = (now - v.publishedAt) / HOUR;
      if (v.views < MIN_VIEWS_YT || ageH > MAX_AGE_H.yt) continue;
      out[cc].yt.push({ ...v, subs: state.ytSubs[v.channelId]?.n ?? null, raw: h.raw });
    }
    state.ytPrev[cc] = nextMap;
  }
  console.log(`[yt] 다른 나라 영상 제외: ${JSON.stringify(foreign)}`);
}

// ---------- 인스타그램 ----------
if (IG_ENABLED && process.env.IG_ACCESS_TOKEN && process.env.IG_USER_ID) {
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
      recordFollowers(st, acc.followers, now);
      st.hot = acc.posts.some((p) => now - p.publishedAt < 48 * HOUR);
      // 이 계정 릴스의 조회수÷좋아요 비율(중앙값). 조회수가 없는 사진·캐러셀은 좋아요×비율로 조회수를 추정한다.
      const ratios = acc.posts.filter((x) => x.views != null && x.likes > 0).map((x) => x.views / x.likes).sort((x, y) => x - y);
      if (ratios.length) st.ratio = ratios[Math.floor(ratios.length / 2)];
      const ratio = st.ratio || IG_DEFAULT_RATIO;
      for (const p of acc.posts) {
        const r = reactionIG(p);
        // 순위는 조회수만 쓴다. 사진·캐러셀은 추정 조회수(est)를 쓰고, 좋아요를 숨긴 게시물은 뺀다.
        const views = p.views ?? (p.likes != null ? Math.round(p.likes * ratio) : null);
        if (views != null)
          observe(state, a.cc, 'ig', { ...p, views, est: p.views == null, cat: a.cat, author: acc.name, username: acc.username, followers: acc.followers }, views, now);
        if (now - p.publishedAt > MAX_AGE_H.ig * HOUR) continue;
        const old = state.igPosts[p.id];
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
      if ([4, 17, 32, 613].includes(e.code) || e.subcode === 5258005) {
        // 5258005: 앱 전체가 차단된 상태(계정 문제 아님)
        // 호출 한도 초과: 계정 탓이 아니므로 실패로 세지 않고 이번 실행의 인스타 조회를 멈춘다.
        console.warn(`[ig] rate limited — stopping for this run`);
        errors.push('ig rate limited');
        break;
      }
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
// items의 raw(점수)로 전체 TOP_N, 카테고리별 CAT_TOP_N 순위와 직전 대비 변동을 매긴다.
function rank(items, key) {
  const full = items.filter((x) => x.raw > 0).sort((a, b) => b.raw - a.raw);
  const max = full[0]?.raw || 1;
  const prevAll = state.ranks[`${key}:all`];
  const hadPrev = !!prevAll && Object.keys(prevAll).length > 0;
  full.forEach((x, i) => {
    x.score = Math.max(1, Math.round((100 * x.raw) / max));
    x.rank = i + 1;
    const pr = prevAll?.[x.id];
    x.delta = pr && x.rank <= TOP_N ? pr - x.rank : null;
    x.isNew = x.rank <= TOP_N && hadPrev && !pr;
  });
  for (const cat of CATEGORIES) {
    const prevCat = state.ranks[`${key}:${cat}`];
    const inCat = full.filter((x) => x.cat === cat).slice(0, CAT_TOP_N);
    inCat.forEach((x, i) => {
      x.crank = i + 1;
      const pr = prevCat?.[x.id];
      x.cdelta = pr ? pr - x.crank : null;
      x.cnew = !!prevCat && Object.keys(prevCat).length > 0 && !pr;
    });
    state.ranks[`${key}:${cat}`] = Object.fromEntries(inCat.map((x) => [x.id, x.crank]));
  }
  const list = full.filter((x) => x.rank <= TOP_N || x.crank);
  state.ranks[`${key}:all`] = Object.fromEntries(list.filter((x) => x.rank <= TOP_N).map((x) => [x.id, x.rank]));
  return list;
}

const periodOut = {};
for (const cc of COUNTRIES) {
  for (const p of ['yt', 'ig']) {
    // 실시간 = 최근 3시간 조회수 증가량 순 (예전 하이프 점수 대신)
    // 예전에 저장된 다른 나라 영상도 순위에서 뺀다
    const local = (items) => (p === 'yt' ? items.filter((x) => isLocal(x, state.ytSubs[x.ch], cc)) : items);
    const list = rank(local(liveItems(state, cc, p, now)), `${cc}:${p}`);
    // 채널 ID가 없는 예전 기록은 채널 이름으로 찾아 채운다 (채널 상세 화면의 '순위에 오른 영상'용)
    out[cc][p] = list.map(({ raw, channelId, ...x }) => {
      const ch = channelId || x.ch || (p === 'yt' && chByName.get(x.author));
      return ch ? { ...x, ch } : x;
    });
    for (const per of PERIODS) {
      const pl = rank(local(periodItems(state, cc, p, per, now)), `${cc}:${p}:${per}`);
      ((periodOut[cc] ||= {})[per] ||= {})[p] = pl.map(({ raw, channelId, ...x }) => x);
    }
  }
}
delete state.smooth; // 예전 점수 평균 기능의 흔적 정리
pruneLive(state, now);
// ---------- 유튜브 인기 댓글 (상위 영상만, 몇 시간에 한 번) ----------
// 웹에서 상세 화면을 열 때 바로 가져오는 브라우저용 키(YT_BROWSER_KEY)가 있으면 미리 모으지 않는다.
if (process.env.YT_API_KEY && !process.env.YT_BROWSER_KEY) {
  const want = new Set();
  for (const cc of COUNTRIES)
    for (const x of out[cc].yt) if (x.rank <= YT_COMMENTS_TOP || x.crank <= 5) want.add(x.id);
  for (const id of want) {
    const c = state.ytComments[id];
    if (c && now - c.t < YT_COMMENTS_REFRESH_H * HOUR) continue;
    try {
      state.ytComments[id] = { t: now, list: await fetchComments(id, YT_COMMENTS_PER_VIDEO) };
    } catch (e) {
      errors.push(`yt comments ${id}: ${e.message}`);
      break; // 할당량 문제일 수 있으니 이번 실행은 멈춘다
    }
  }
  for (const [id, c] of Object.entries(state.ytComments)) if (now - c.t > 24 * HOUR) delete state.ytComments[id];
}

// ---------- 저장 ----------
state.lastRun = now;
quota.used += ytUnits();
fs.mkdirSync(OUT_DIR, { recursive: true });
const meta = {
  updatedAt: now,
  countries: COUNTRIES,
  ytUnits: ytUnits(),
  ytUnitsToday: quota.used,
  ytQuotaDay: quota.day,
  ytUnitsYesterday: quota.prevUsed ?? null,
  igCalls: igCalls(),
  igUsage: igUsage(),
  errors: errors.length,
};
for (const cc of COUNTRIES) {
  writeJSON(path.join(OUT_DIR, `${cc}.json`), { updatedAt: now, ...out[cc] });
  for (const per of PERIODS)
    writeJSON(path.join(OUT_DIR, `${cc}-${per}.json`), {
      updatedAt: now, since: now - WINDOWS[per], ...periodOut[cc]?.[per],
    });
  writeJSON(path.join(OUT_DIR, `${cc}-igaccounts.json`), { updatedAt: now, ...hotAccounts(state, SEEDS, cc, now) });
  writeJSON(path.join(OUT_DIR, `${cc}-ytchannels.json`), { updatedAt: now, ...hotChannels(state, cc, now) });
  const comments = {};
  for (const x of out[cc].yt) if (state.ytComments[x.id]?.list?.length) comments[x.id] = state.ytComments[x.id].list;
  writeJSON(path.join(OUT_DIR, `comments-${cc}.json`), comments);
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
  const empty = { v: 1, ytPrev: {}, ytSubs: {}, igAccounts: {}, igPosts: {}, ranks: {}, ytComments: {}, ytPool: {}, periods: {} };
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
