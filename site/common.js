// 화면 공통 유틸
import { t, getLang } from './i18n.js';
export { t, setLang, getLang } from './i18n.js';
export const COUNTRIES = [
  { code: 'KR', flag: '🇰🇷', native: '한국' },
  { code: 'US', flag: '🇺🇸', native: 'USA' },
  { code: 'JP', flag: '🇯🇵', native: '日本' },
];
// 카테고리 값은 데이터 파일·주소에 쓰는 한국어 그대로 두고, 화면에는 t('cat.<값>')으로 보여준다
export const CATS = ['전체', '음악', '엔터', '게임', '스포츠', '뉴스', '뷰티·패션', '기타'];

// 처음 온 사람의 국가: 기기 시간대로 접속한 나라를 판별한다 (서버 없이 바로 알 수 있고, VPN이 아니면 실제 위치와 같다)
// 시간대를 모를 때만 브라우저 언어를 본다. 목록에 없는 나라는 영어 화면인 미국으로 보낸다.
export function guessCountry() {
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch {}
  if (tz === 'Asia/Seoul') return 'KR';
  if (tz === 'Asia/Tokyo') return 'JP';
  if (tz) return 'US';
  const langs = navigator.languages || [navigator.language || ''];
  for (const l of langs) {
    const v = l.toLowerCase();
    if (v.startsWith('ko')) return 'KR';
    if (v.startsWith('ja')) return 'JP';
  }
  return 'US';
}

const cache = {};
export async function loadJSON(name, fresh = false) {
  if (!fresh && cache[name]) return cache[name];
  const r = await fetch(`data/${name}.json?t=${Math.floor(Date.now() / 60000)}`);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return (cache[name] = await r.json());
}

export function ago(ts) {
  const m = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (m < 1) return t('justNow');
  if (m < 60) return t('minAgo', m);
  const h = Math.floor(m / 60);
  if (h < 24) return t('hourAgo', h);
  return t('dayAgo', Math.floor(h / 24));
}

export function num(n) {
  if (n == null) return '–';
  const lang = getLang();
  if (lang === 'en') {
    for (const [v, u] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']])
      if (n >= v) return trim((n / v).toFixed(n >= v * 100 ? 0 : 1)) + u;
    return String(n);
  }
  if (lang === 'ja') {
    if (n >= 1e8) return trim((n / 1e8).toFixed(n >= 1e9 ? 0 : 1)) + '億';
    if (n >= 1e4) return trim((n / 1e4).toFixed(n >= 1e5 ? 0 : 1)) + '万';
    return n.toLocaleString('ja-JP');
  }
  if (n >= 1e8) return trim((n / 1e8).toFixed(n >= 1e9 ? 0 : 1)) + '억';
  if (n >= 1e4) return trim((n / 1e4).toFixed(n >= 1e5 ? 0 : 1)) + '만';
  if (n >= 1e3) return trim((n / 1e3).toFixed(1)) + '천';
  return String(n);
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function deltaHTML(delta, isNew) {
  if (isNew) return '<span class="d new">NEW</span>';
  if (delta == null) return '<span class="d same">–</span>';
  if (delta > 0) return `<span class="d up">▲${delta}</span>`;
  if (delta < 0) return `<span class="d down">▼${-delta}</span>`;
  return '<span class="d same">–</span>';
}

export function typeBadge(p, x) {
  if (p === 'yt') return x.short ? '<span class="badge">Shorts</span>' : '';
  return (['reel', 'carousel', 'video'].includes(x.type) ? `<span class="badge">${t('badge.' + x.type)}</span>` : '');
}

export function img(src, alt = '') {
  if (!src) return '';
  return `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`;
}

export async function share(title) {
  const url = location.href;
  if (navigator.share) {
    try { await navigator.share({ title, url }); } catch {}
  } else {
    try { await navigator.clipboard.writeText(url); alertLite(t('copied')); } catch {}
  }
}

function alertLite(msg) {
  const d = document.createElement('div');
  d.textContent = msg;
  d.style.cssText = 'position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:#000c;color:#fff;padding:8px 14px;border-radius:999px;font-size:13px;z-index:99';
  document.body.appendChild(d);
  setTimeout(() => d.remove(), 1600);
}

export const SHARE_ICON =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>';

const trim = (s) => s.replace(/\.0$/, '');
