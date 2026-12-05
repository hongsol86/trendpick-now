import {
  COUNTRIES, CATS, guessCountry, loadJSON, ago, num, esc, deltaHTML, typeBadge, img, share, SHARE_ICON,
} from './common.js';

const AD_EVERY = 25;
const PERS = ['live', 'day', 'week', 'month'];
const MAX_ALL = 200;
const MAX_CAT = 50;

const q = new URLSearchParams(location.search);
const st = {
  c: COUNTRIES.some((x) => x.code === q.get('c')) ? q.get('c') : localGet('country') || guessCountry(),
  p: q.get('p') === 'ig' ? 'ig' : 'yt',
  cat: CATS.includes(q.get('cat')) ? q.get('cat') : '전체',
  per: PERS.includes(q.get('per')) ? q.get('per') : 'live',
};
let data = null;

const $ = (id) => document.getElementById(id);
$('share').innerHTML = SHARE_ICON;
$('share').onclick = () => share(document.title);

$('country').innerHTML = COUNTRIES.map((x) => `<option value="${x.code}">${x.name}</option>`).join('');
$('country').onchange = (e) => {
  st.c = e.target.value;
  localSet('country', st.c);
  load();
};
$('tabs').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  st.p = b.dataset.p;
  render();
  scrollTo0();
};
$('chips').innerHTML = CATS.map((c) => `<button data-cat="${c}">${c}</button>`).join('');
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

const fileOf = () => (st.per === 'live' ? st.c : `${st.c}-${st.per}`);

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
  if (st.cat !== '전체') params.set('cat', st.cat);
  return `?${params}`;
}

const PER_NOTE = {
  live: { yt: '지금 조회수·반응이 가장 빠르게 붙는 영상 순위예요.', ig: '주요 계정의 최근 게시물 중 반응이 가장 빠르게 붙는 순서예요.' },
  day: '오늘 0시(현지 시각)부터 조회수·반응이 가장 많이 늘어난 순위예요.',
  week: '이번 주 월요일 0시(현지 시각)부터 조회수·반응이 가장 많이 늘어난 순위예요.',
  month: '이번 달 1일 0시(현지 시각)부터 조회수·반응이 가장 많이 늘어난 순위예요.',
};

function render() {
  const country = COUNTRIES.find((x) => x.code === st.c);
  $('country').value = st.c;
  $('flag').textContent = country.flag;
  for (const b of $('tabs').children) b.setAttribute('aria-selected', b.dataset.p === st.p);
  for (const b of $('chips').children) b.setAttribute('aria-pressed', b.dataset.cat === st.cat);
  for (const b of $('periods').children) b.setAttribute('aria-pressed', b.dataset.per === st.per);

  history.replaceState(null, '', urlFor());
  document.title = `${country.name} 실시간 ${st.p === 'ig' ? '인스타그램' : '유튜브'} 순위 · 트렌드픽 나우`;

  $('updated').textContent = data ? `${ago(data.updatedAt)} 갱신` : '';
  $('note').textContent = st.per === 'live' ? PER_NOTE.live[st.p] : PER_NOTE[st.per];

  if (!data) {
    $('content').innerHTML = '<p class="empty">순위를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.</p>';
    return;
  }
  $('content').innerHTML = renderList(st.p);
}

function pick(p) {
  const all = data[p] || [];
  if (st.cat === '전체')
    return all.filter((x) => x.rank <= MAX_ALL).map((x) => ({ ...x, r: x.rank, d: x.delta, n: x.isNew }));
  return all
    .filter((x) => x.cat === st.cat && x.crank && x.crank <= MAX_CAT)
    .sort((a, b) => a.crank - b.crank)
    .map((x) => ({ ...x, r: x.crank, d: x.cdelta, n: x.cnew }));
}

const link = (p, x) => `item.html?c=${st.c}&p=${p}${st.per !== 'live' ? '&per=' + st.per : ''}&id=${encodeURIComponent(x.id)}`;

function renderList(p) {
  const items = pick(p);
  if (!items.length) return '<p class="empty">아직 이 카테고리에 순위가 없어요.</p>';
  let html = '<ol class="list">';
  items.forEach((x, i) => {
    if (i > 0 && i % AD_EVERY === 0) {
      // 25위마다 배너 광고 자리 (AdSense 승인 후 광고 코드를 넣는다)
      html += '<li class="ad-banner" aria-hidden="true"></li>';
    }
    const reach = x.views != null ? '조회수 ' + num(x.views) : '좋아요 ' + num(x.likes);
    const gain = st.per !== 'live' && x.gain != null ? ` · ${PER_LABEL[st.per]} +${num(x.gain)}` : '';
    const meta = `${esc(x.author)} · ${ago(x.publishedAt)} · ${reach}${gain}`;
    html += `<li><a class="card" href="${link(p, x)}">
      <div class="rank"><span class="n">${x.r}</span>${deltaHTML(x.d, x.n)}</div>
      <div class="thumb ${p === 'ig' ? 'sq' : ''}">${img(x.thumb)}${typeBadge(p, x)}</div>
      <div class="info"><p class="title">${esc(x.title) || '(내용 없음)'}</p><div class="sub wrap2">${meta}</div></div>
    </a></li>`;
  });
  html += `</ol><p class="end">${items.length}위까지 모두 봤어요</p>`;
  return html;
}

const PER_LABEL = { day: '오늘', week: '이번 주', month: '이번 달' };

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
  if (pulled) load(true);
});

document.addEventListener('visibilitychange', () => { if (!document.hidden) load(true); });
setInterval(() => load(true), 5 * 60e3);

function localGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localSet(k, v) { try { localStorage.setItem(k, v); } catch {} }

load();
