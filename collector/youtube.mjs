import { YT_CHART_PAGES, YT_CATEGORIES, YT_CAT_MAP } from './config.mjs';

const API = 'https://www.googleapis.com/youtube/v3';
let units = 0;
export const ytUnits = () => units;

async function call(path, params) {
  const qs = new URLSearchParams({ ...params, key: process.env.YT_API_KEY });
  units += 1;
  const r = await fetch(`${API}/${path}?${qs}`);
  const j = await r.json();
  if (!r.ok) throw new Error(`YouTube ${r.status}: ${j.error?.message || 'error'}`);
  return j;
}

// 국가 하나의 인기 차트(전체 + 카테고리별)를 받아 영상 목록으로 합친다.
export async function fetchCountry(cc) {
  const videos = new Map();
  const add = (items) => {
    for (const it of items || []) if (!videos.has(it.id)) videos.set(it.id, toVideo(it));
  };
  const base = { part: 'snippet,statistics,contentDetails', chart: 'mostPopular', regionCode: cc, maxResults: 50 };

  let pageToken;
  for (let i = 0; i < YT_CHART_PAGES; i++) {
    const j = await call('videos', pageToken ? { ...base, pageToken } : base);
    add(j.items);
    pageToken = j.nextPageToken;
    if (!pageToken) break;
  }
  for (const cat of YT_CATEGORIES) {
    try {
      const j = await call('videos', { ...base, videoCategoryId: cat });
      add(j.items);
    } catch (e) {
      // 나라에 따라 없는 카테고리가 있다. 건너뛴다.
      console.warn(`[yt] ${cc} category ${cat}: ${e.message}`);
    }
  }
  return [...videos.values()];
}

// 채널 구독자 수 (50개씩). 하루 한 번만 갱신하도록 호출하는 쪽에서 캐시한다.
export async function fetchSubscribers(channelIds) {
  const out = {};
  for (let i = 0; i < channelIds.length; i += 50) {
    const ids = channelIds.slice(i, i + 50);
    const j = await call('channels', { part: 'statistics', id: ids.join(','), maxResults: 50 });
    for (const c of j.items || []) out[c.id] = Number(c.statistics?.subscriberCount || 0);
    for (const id of ids) if (!(id in out)) out[id] = 0;
  }
  return out;
}

function toVideo(it) {
  const s = it.snippet || {};
  const st = it.statistics || {};
  const th = s.thumbnails || {};
  const dur = parseDuration(it.contentDetails?.duration);
  return {
    id: it.id,
    title: s.title,
    author: s.channelTitle,
    channelId: s.channelId,
    thumb: (th.medium || th.high || th.default || {}).url,
    thumbLarge: (th.maxres || th.standard || th.high || th.medium || {}).url,
    url: `https://www.youtube.com/watch?v=${it.id}`,
    cat: YT_CAT_MAP[s.categoryId] || '기타',
    publishedAt: Date.parse(s.publishedAt),
    views: Number(st.viewCount || 0),
    likes: st.likeCount != null ? Number(st.likeCount) : null,
    comments: st.commentCount != null ? Number(st.commentCount) : null,
    short: dur > 0 && dur <= 180,
  };
}

function parseDuration(iso) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || '');
  if (!m) return 0;
  return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
}
