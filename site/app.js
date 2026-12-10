// 인스타그램 기능을 다시 보이게 하려면 true로 바꾸고 index.html 인스타그램 탭의 hidden을 지운다
const SHOW_IG = false;
import {
  COUNTRIES, CATS, guessCountry, loadJSON, ago, num, esc, deltaHTML, typeBadge, img, share, SHARE_ICON, t, setLang,
} from './common.js';
import { isSeen, newSince } from './seen.js';

const AD_EVERY = 25;
const PERS = ['live', 'day', 'week', 'month', 'acct']; // acct = 핫한 계정(인스타)·채널(유튜브)
const MAX_ALL = 200;
const MAX_CAT = 50;

const q = new URLSearchParams(location.search);
const st = {
  c: COUNTRIES.some((x) => x.code === q.get('c')) ? q.get('c') : localGet('country') || guessCountry(),
  p: SHOW_IG && q.get('p') === 'ig' ? 'ig' : 'yt',
  sort: q.get('sort') === 'total' ? 'total' : 'gain',
  cat: CATS.includes(q.get('cat')) ? q.get('cat') : '전체',
  per: PERS.includes(q.get('per')) ? q.get('per') : 'live',
};
let data = null;

const $ = (id) => document.getElementById(id);
$('share').innerHTML = SHARE_ICON;
$('share').onclick = () => share(document.title);

// 나라 이름은 그 나라 말로 보여준다 (언어도 함께 바뀌므로)
$('country').innerHTML = COUNTRIES.map((x) => `<option value="${x.code}">${x.native}</option>`).join('');
$('country').onchange = (e) => {
  st.c = e.target.value;
  localSet('country', st.c);
  load();
};
$('tabs').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const before = fileOf();
  st.p = b.dataset.p;
  if (fileOf() !== before) load(); // 핫한 계정은 데이터 파일이 다르다
  else render();
  scrollTo0();
};

$('chips').innerHTML = CATS.map((c) => `<button data-cat="${c}" data-i18n="cat.${c}">${c}</button>`).join('');
$('sortchips').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b || b.dataset.sort === st.sort) return;
  st.sort = b.dataset.sort;
  render();
  scrollTo0();
};
$('chips').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  st.cat = b.dataset.cat;
  render();
  scrollTo0();
};

$('periods').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  st.per = b.dataset.per;
  load();
  scrollTo0();
};

const fileOf = () =>
  st.per === 'acct' ? `${st.c}-${st.p === 'ig' ? 'igaccounts' : 'ytchannels'}` : st.per === 'live' ? st.c : `${st.c}-${st.per}`;

async function load(fresh = false) {
  try {
    data = await loadJSON(fileOf(), fresh);
  } catch {
    data = null;
  }
  render();
}

function urlFor() {
  const params = new URLSearchParams({ c: st.c, p: st.p });
  if (st.per !== 'live') params.set('per', st.per);
  if (st.per === 'acct' && st.sort === 'total') params.set('sort', 'total');
  if (catOf() !== '전체') params.set('cat', catOf());
  return `?${params}`;
}

// 실제로 적용되는 카테고리 (인스타그램은 항상 전체)
const catOf = () => (st.p === 'yt' ? st.cat : '전체');


function render() {
  const country = COUNTRIES.find((x) => x.code === st.c);
  setLang(st.c);
  document.querySelector('a[href^="privacy.html"]').href = `privacy.html?lang=${document.documentElement.lang}`;
  document.querySelector('a[href^="about.html"]').href = `about.html?lang=${document.documentElement.lang}`;
  $('country').value = st.c;
  $('flag').textContent = country.flag;
  for (const b of $('tabs').children) b.setAttribute('aria-selected', b.dataset.p === st.p);
  // 인스타그램은 계정 단위 분류라 카테고리가 정확하지 않아 전체 순위만 보여준다
  $('chips').hidden = st.p !== 'yt';
  $('per-acct').textContent = t('acct.' + st.p);
  if (st.per === 'acct') $('chips').hidden = true;
  $('sortchips').hidden = st.per !== 'acct';
  for (const b of $('sortchips').children) b.setAttribute('aria-pressed', b.dataset.sort === st.sort);
  for (const b of $('chips').children) b.setAttribute('aria-pressed', b.dataset.cat === st.cat);
  for (const b of $('periods').children) b.setAttribute('aria-pressed', b.dataset.per === st.per);

  history.replaceState(null, '', urlFor());
  document.title = 'Killi Chart';

  $('updated').textContent = data ? t('updated', ago(data.updatedAt)) : '';
  // 수집이 45분 넘게 멈춰 있으면 오래된 순위라고 알린다
  const late = data && Date.now() - data.updatedAt > 45 * 60e3;
  $('stale').hidden = !late;
  if (late) $('stale').textContent = t('stale', ago(data.updatedAt));
  // 채널 순위 화면은 설명 문구 없이 바로 목록을 보여준다
  $('note').textContent = st.per === 'acct' ? '' : st.per === 'live' ? t('note.live.' + st.p) : t('note.' + st.per);
  $('note').hidden = st.per === 'acct';

  if (!data) {
    $('content').innerHTML = `<p class="empty">${t('loadFail')}</p>`;
    return;
  }
  $('content').innerHTML = st.per === 'acct' ? renderAccounts() : renderList(st.p);
  $('fresh-go')?.addEventListener('click', () => {
    const el = document.querySelector('.card.fresh');
    if (el) scrollTo({ top: el.getBoundingClientRect().top + scrollY - 70, behavior: 'smooth' });
  });
  window.KilliAds?.fill();
}

function pick(p) {
  const all = data[p] || [];
  if (catOf() === '전체')
    return all.filter((x) => x.rank <= MAX_ALL).map((x) => ({ ...x, r: x.rank, d: x.delta, n: x.isNew }));
  return all
    .filter((x) => x.cat === catOf() && x.crank && x.crank <= MAX_CAT)
    .sort((a, b) => a.crank - b.crank)
    .map((x) => ({ ...x, r: x.crank, d: x.cdelta, n: x.cnew }));
}

const link = (p, x) => `item.html?c=${st.c}&p=${p}${st.per !== 'live' ? '&per=' + st.per : ''}&id=${encodeURIComponent(x.id)}`;

function renderList(p) {
  const items = pick(p);
  if (!items.length) return `<p class="empty">${t('emptyCat')}</p>`;
  // 지난 방문 이후 새로 순위에 들어온 영상, 아직 안 본 영상
  const fresh = newSince(`${st.c}:${p}:${st.per}:${catOf()}`, items.map((x) => x.id));
  const freshUnseen = items.filter((x) => fresh.has(x.id) && !isSeen(x.id)).length;
  let html = freshUnseen
    ? `<button class="fresh-bar" id="fresh-go"><i class="dot"></i>${t('freshBar', freshUnseen)}<span>${t('freshGo')}</span></button>`
    : '';
  html += '<ol class="list">';
  items.forEach((x, i) => {
    if (i > 0 && i % AD_EVERY === 0) {
      // 25위마다 인피드 광고 (ads.js가 AdSense 승인 후 채운다. 비어 있으면 숨김)
      html += '<li class="ad-banner" data-ad="feed"></li>';
    }
    // 채널명 · 업로드 시점 · 순위 기준 숫자
    // 실시간 탭은 총 조회수, 오늘·이번 주·이번 달 탭은 순위 기준인 그 기간 증가분을 보여준다
    const author = p === 'yt' ? x.author : x.author || x.username;
    const figure = st.per === 'live'
      ? t('views', num(x.views), x.est)
      : `<b class="gain">${t('gainOf', st.per, num(x.gain))}</b>`;
    const meta = [author && esc(author), ago(x.publishedAt), figure].filter(Boolean).join(' · ');
    const seen = isSeen(x.id);
    // 빨간 점: 올라온 지 24시간 안 된 영상
    const recent = x.publishedAt && Date.now() - x.publishedAt < 864e5;
    const cls = seen ? ' seen' : fresh.has(x.id) ? ' unseen fresh' : ' unseen';
    html += `<li><a class="card${cls}" href="${link(p, x)}">
      <div class="rank"><span class="n">${x.r}</span>${deltaHTML(x.d, x.n)}</div>
      <div class="thumb ${p === 'ig' ? 'sq' : ''}">${img(x.thumb)}${typeBadge(p, x)}</div>
      <div class="info"><p class="title">${recent ? '<i class="dot" aria-hidden="true"></i>' : ''}${esc(x.title) || t('noTitle')}</p><div class="sub wrap2">${meta}</div></div>
    </a></li>`;
  });
  html += `</ol><p class="end">${t('end', items.length)}</p>`;
  return html;
}



// ---------- 채널·계정 순위 ----------
function renderAccounts() {
  const list = (st.sort === 'total' ? data.byTotal : data.accounts) || [];
  if (!list.length) return `<p class="empty">${t('emptyAcct')}</p>`;
  let html = '<ol class="list">';
  list.forEach((a, i) => {
    if (i > 0 && i % AD_EVERY === 0) html += '<li class="ad-banner" data-ad="feed"></li>';
    const sign = a.gain > 0 ? '+' : a.gain < 0 ? '−' : '';
    // 유튜브 채널은 사이트 안의 채널 상세 화면으로, 인스타 계정은 원본으로
    const href = st.p === 'yt' && a.id
      ? `channel.html?c=${st.c}&id=${encodeURIComponent(a.id)}${st.sort === 'total' ? '&sort=total' : ''}`
      : esc(a.url);
    const ext = href.startsWith('channel.html') ? '' : ' target="_blank" rel="noopener"';
    html += `<li><a class="card acct" href="${href}"${ext}>
      <div class="rank"><span class="n">${a.rank}</span></div>
      <div class="avatar">${a.avatar ? img(a.avatar, a.name) : ''}</div>
      <div class="info"><p class="title">${esc(a.name)}</p>
        <div class="sub">${[a.u && (st.p === 'ig' ? '@' + esc(a.u) : esc(a.u)), t(st.p === 'ig' ? 'followers' : 'subs', num(a.followers))].filter(Boolean).join(' · ')}</div>
        <div class="sub">${t('gain7', `<b class="gain${a.gain < 0 ? ' down' : ''}">${sign}${num(Math.abs(a.gain))}</b>${a.pct ? ` (${sign}${(Math.abs(a.pct) * 100).toFixed(2)}%)` : ''}`)}</div></div>
    </a></li>`;
  });
  return html + `</ol><p class="end">${t('end', list.length)}</p>`;
}

function scrollTo0() {
  window.scrollTo(0, 0);
}

// 당겨서 새로고침
let startY = null;
addEventListener('touchstart', (e) => { startY = scrollY <= 0 ? e.touches[0].clientY : null; }, { passive: true });
addEventListener('touchmove', (e) => {
  if (startY == null) return;
  const dy = e.touches[0].clientY - startY;
  $('ptr').style.height = dy > 20 ? `${Math.min(dy / 2, 44)}px` : '0';
  $('ptr').style.lineHeight = $('ptr').style.height;
}, { passive: true });
addEventListener('touchend', () => {
  if (startY == null) return;
  const pulled = parseInt($('ptr').style.height) >= 40;
  $('ptr').style.height = '0';
  startY = null;
  if (pulled) { window.KilliTrack?.('pull_refresh', { country: st.c }); load(true); }
});

document.addEventListener('visibilitychange', () => { if (!document.hidden) load(true); });
setInterval(() => load(true), 5 * 60e3);

function localGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localSet(k, v) { try { localStorage.setItem(k, v); } catch {} }

load();
