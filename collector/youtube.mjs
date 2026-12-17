import { YT_CHART_PAGES, YT_CATEGORIES, YT_CAT_MAP } from './config.mjs';
import { localeHints } from './locale.mjs';

const API = 'https://www.googleapis.com/youtube/v3';
let units = 0;
export const ytUnits = () => units;

async function call(path, params, cost = 1) {
  const qs = new URLSearchParams({ ...params, key: process.env.YT_API_KEY });
  units += cost;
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

// 채널의 최근 업로드 (업로드 재생목록 = 'UU' + 채널ID 뒷부분). 1유닛.
export async function fetchRecentUploads(channelId, n = 10) {
  const j = await call('playlistItems', {
    part: 'contentDetails', playlistId: 'UU' + channelId.slice(2), maxResults: n,
  });
  return (j.items || []).map((it) => ({
    id: it.contentDetails.videoId,
    publishedAt: Date.parse(it.contentDetails.videoPublishedAt),
  }));
}

// 영상 ID 목록의 상세 정보 (50개씩 1유닛)
export async function fetchVideos(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 50) {
    const j = await call('videos', { part: 'snippet,statistics,contentDetails', id: ids.slice(i, i + 50).join(','), maxResults: 50 });
    for (const it of j.items || []) out.push(toVideo(it));
  }
  return out;
}

// 채널 구독자 수 (50개씩). 하루 한 번만 갱신하도록 호출하는 쪽에서 캐시한다.
export async function fetchSubscribers(channelIds) {
  // 구독자 수 + 채널 이름·사진 (snippet을 함께 받아도 1유닛). 구독자 수는 유튜브가 앞 세 자리로 반올림해서 준다.
  const out = {};
  for (let i = 0; i < channelIds.length; i += 50) {
    const ids = channelIds.slice(i, i + 50);
    const j = await call('channels', { part: 'snippet,statistics', id: ids.join(','), maxResults: 50 });
    for (const c of j.items || []) {
      const th = c.snippet?.thumbnails || {};
      out[c.id] = {
        n: c.statistics?.hiddenSubscriberCount ? 0 : Number(c.statistics?.subscriberCount || 0),
        name: c.snippet?.title || '',
        avatar: (th.medium || th.default || {}).url || null,
        handle: c.snippet?.customUrl || null,
        country: c.snippet?.country || null,
        lang: c.snippet?.defaultLanguage || null,
      };
    }
    for (const id of ids) if (!(id in out)) out[id] = { n: 0 };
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
    dur, // 영상 길이(초)
    // 나라 판단용(locale.mjs): 오디오 언어·기본 언어, 설명·태그의 글자 종류, 음원 유통사
    audioLang: s.defaultAudioLanguage || undefined,
    lang: s.defaultLanguage || undefined,
    ...localeHints(s),
    lc: 1, // 위 정보를 받은 기록 (예전 기록과 구분)
  };
}

function parseDuration(iso) {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || '');
  if (!m) return 0;
  return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
}

// 인기 댓글 (관련성 순 상위 n개). 댓글이 꺼진 영상은 빈 배열.
export async function fetchComments(videoId, n = 10) {
  try {
    const j = await call('commentThreads', {
      part: 'snippet', videoId, order: 'relevance', maxResults: n, textFormat: 'plainText',
    });
    return (j.items || []).map((it) => {
      const c = it.snippet?.topLevelComment?.snippet || {};
      const text = String(c.textDisplay || '').replace(/\n{2,}/g, '\n');
      return {
        author: c.authorDisplayName,
        text: text.length > 300 ? text.slice(0, 297) + '…' : text,
        likes: c.likeCount || 0,
        at: Date.parse(c.publishedAt),
      };
    });
  } catch (e) {
    if (/disabled|403|404/.test(e.message)) return [];
    throw e;
  }
}


// 채널 검색 (100유닛, 최대 50개): 나라·언어를 지정해 채널 ID만 받는다
export async function searchChannels(cc, lang, q, order, pageToken) {
  const params = { part: 'id', type: 'channel', regionCode: cc, relevanceLanguage: lang, order, maxResults: 50 };
  if (q) params.q = q;
  if (pageToken) params.pageToken = pageToken;
  const j = await call('search', params, 100);
  return { ids: (j.items || []).map((it) => it.id?.channelId).filter(Boolean), next: j.nextPageToken || '' };
}

// 채널이 추천하는 채널(채널 홈의 '추천 채널' 섹션). 1유닛.
export async function fetchFeaturedChannels(channelId) {
  const j = await call('channelSections', { part: 'contentDetails', channelId });
  const out = new Set();
  for (const it of j.items || []) for (const id of it.contentDetails?.channels || []) if (id !== channelId) out.add(id);
  return [...out];
}
