import { GRAPH_VERSION, IG_MEDIA_PER_ACCOUNT, IG_USAGE_STOP } from './config.mjs';

let calls = 0;
let usage = 0;
export const igCalls = () => calls;
export const igUsage = () => usage;
export const igOverLimit = () => usage >= IG_USAGE_STOP;

const FIELDS =
  `username,name,profile_picture_url,followers_count,` +
  `media.limit(${IG_MEDIA_PER_ACCOUNT}){id,caption,media_type,media_product_type,timestamp,` +
  `like_count,comments_count,view_count,permalink,media_url,thumbnail_url}`;

// Business Discovery로 다른 프로페셔널 계정의 최근 게시물을 받는다.
export async function fetchAccount(username) {
  const { IG_ACCESS_TOKEN, IG_USER_ID } = process.env;
  const url =
    `https://graph.facebook.com/${GRAPH_VERSION}/${IG_USER_ID}` +
    `?fields=business_discovery.username(${encodeURIComponent(username)}){${FIELDS}}` +
    `&access_token=${IG_ACCESS_TOKEN}`;
  calls += 1;
  const r = await fetch(url);
  try {
    usage = Math.max(usage, JSON.parse(r.headers.get('x-app-usage') || '{}').call_count || 0);
  } catch {}
  const j = await r.json();
  if (!r.ok || !j.business_discovery) {
    const err = new Error(`Instagram ${r.status}: ${j.error?.message || 'no data'}`);
    err.code = j.error?.code;
    err.subcode = j.error?.error_subcode;
    throw err;
  }
  const b = j.business_discovery;
  return {
    username: b.username || username,
    name: b.name || b.username || username,
    avatar: b.profile_picture_url || null,
    followers: b.followers_count || 0,
    posts: (b.media?.data || []).map((m) => ({
      id: m.id,
      title: firstLine(m.caption),
      thumb: m.thumbnail_url || m.media_url || null,
      url: m.permalink,
      type: m.media_product_type === 'REELS' ? 'reel' : m.media_type === 'CAROUSEL_ALBUM' ? 'carousel' : m.media_type === 'VIDEO' ? 'video' : 'photo',
      publishedAt: Date.parse(m.timestamp),
      views: m.view_count ?? null,
      likes: m.like_count ?? null,
      comments: m.comments_count ?? 0,
    })),
  };
}

function firstLine(s) {
  if (!s) return '';
  const t = s.split('\n').find((l) => l.trim()) || '';
  return t.length > 120 ? t.slice(0, 117) + '…' : t;
}
