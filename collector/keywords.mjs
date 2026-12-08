// 지금 뜨는 검색어(구글 트렌드 실시간 인기 검색어) + 검색어별 유튜브 영상 순위.
// - 검색어: 구글 트렌드 RSS (나라별, 무료). 검색량이 큰 순으로 상위 KW_TOP개.
// - 영상: 유튜브에서 그 검색어로 최근 24시간 안에 올라온 영상을 조회수 순으로 최대 50개.
//   검색(search.list)은 한 번에 100유닛이라 하루 상한(KW_DAILY_UNITS)을 두고,
//   새로 뜬 검색어를 먼저, 그다음 오래된 결과부터 다시 검색한다. 사이사이 조회수만 싸게(1유닛) 갱신한다.

import { searchRecentVideoIds, fetchVideos } from './youtube.mjs';

export const KW_TOP = 5;
const KW_DAILY_UNITS = Number(process.env.KW_DAILY_UNITS || 3000);
const RESEARCH_H = 6; // 같은 검색어는 6시간이 지나야 다시 검색
const STATS_H = 1; // 조회수 갱신 주기
const H = 3600e3, D = 24 * H;

function parseTraffic(s) {
  const m = String(s || '').replace(/,/g, '').match(/([\d.]+)\s*([KkMm만천]?)/);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  const mul = { K: 1e3, k: 1e3, M: 1e6, m: 1e6, 천: 1e3, 만: 1e4 }[m[2]] || 1;
  return Math.round(n * mul);
}
const unescape = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
const tag = (xml, name) => { const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`)); return m ? unescape(m[1]) : ''; };

export function parseTrendsRss(xml) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, it]) => ({
    q: tag(it, 'title'),
    trafficLabel: tag(it, 'ht:approx_traffic'),
    traffic: parseTraffic(tag(it, 'ht:approx_traffic')),
    at: Date.parse(tag(it, 'pubDate')) || null,
    news: tag(it, 'ht:news_item_title') || null,
  })).filter((x) => x.q);
}

export async function fetchTrends(cc) {
  const r = await fetch(`https://trends.google.com/trending/rss?geo=${cc}`, { headers: { 'user-agent': 'Mozilla/5.0 KilliChart' } });
  if (!r.ok) throw new Error(`trends ${cc} ${r.status}`);
  return parseTrendsRss(await r.text());
}

// 유튜브 쿼터는 미국 태평양 시간 자정에 초기화된다
const ptDay = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date(now));

export async function updateKeywords(state, countries, now, log = console) {
  const kw = (state.kw ||= { day: '', used: 0, cache: {} });
  if (kw.day !== ptDay(now)) { kw.day = ptDay(now); kw.used = 0; }
  const out = {};
  const wanted = [];
  for (const cc of countries) {
    let trends = [];
    try {
      trends = (await fetchTrends(cc)).sort((a, b) => b.traffic - a.traffic).slice(0, KW_TOP);
      kw[`trends:${cc}`] = trends;
    } catch (e) {
      log.warn?.(`[kw] ${cc}: ${e.message}`);
      trends = kw[`trends:${cc}`] || []; // 실패하면 지난번 검색어를 그대로 쓴다
    }
    out[cc] = trends;
    trends.forEach((t, i) => wanted.push({ cc, t, i }));
  }

  // 1) 새 검색어 → 2) 오래된 결과 순으로 다시 검색 (하루 상한 안에서)
  const key = (cc, q) => `${cc}:${q}`;
  const need = wanted
    .map((w) => ({ ...w, c: kw.cache[key(w.cc, w.t.q)] }))
    .filter((w) => !w.c || now - w.c.t > RESEARCH_H * H)
    .sort((a, b) => (a.c ? a.c.t : -Infinity) - (b.c ? b.c.t : -Infinity) || a.i - b.i);
  for (const w of need) {
    if (kw.used + 101 > KW_DAILY_UNITS) break;
    try {
      const ids = await searchRecentVideoIds(w.cc, w.t.q, now - D);
      kw.used += 100;
      const vids = ids.length ? await fetchVideos(ids) : [];
      if (ids.length) kw.used += 1;
      kw.cache[key(w.cc, w.t.q)] = { t: now, st: now, items: vids };
    } catch (e) {
      log.warn?.(`[kw] search ${w.cc} "${w.t.q}": ${e.message}`);
      if (/quota/i.test(e.message)) break;
    }
  }

  // 조회수만 갱신 (1유닛씩)
  for (const w of wanted) {
    const c = kw.cache[key(w.cc, w.t.q)];
    if (!c || !c.items.length || now - c.st < STATS_H * H || kw.used + 1 > KW_DAILY_UNITS) continue;
    try {
      const fresh = await fetchVideos(c.items.map((v) => v.id));
      kw.used += 1;
      c.items = fresh;
      c.st = now;
    } catch (e) {
      log.warn?.(`[kw] stats ${w.cc} "${w.t.q}": ${e.message}`);
    }
  }

  // 화면용: 검색 시점 기준 최근 24시간 안에 올라온 영상만, 조회수 순
  const files = {};
  for (const cc of countries) {
    files[cc] = {
      updatedAt: now,
      keywords: out[cc].map((t) => {
        const c = kw.cache[key(cc, t.q)];
        const items = (c?.items || [])
          .filter((v) => v.publishedAt >= (c.t - D))
          .sort((a, b) => b.views - a.views)
          .map(({ channelId, ...v }, i) => ({ ...v, rank: i + 1, gain: v.views }));
        return { q: t.q, traffic: t.trafficLabel, at: t.at, news: t.news, searchedAt: c?.t ?? null, items };
      }),
    };
  }

  // 지금 목록에 없고 하루 넘게 지난 검색 결과는 지운다
  const keep = new Set(wanted.map((w) => key(w.cc, w.t.q)));
  for (const [k, c] of Object.entries(kw.cache)) if (!keep.has(k) && now - c.t > D) delete kw.cache[k];
  return files;
}
