import {
  COUNTRIES, CATS, guessCountry, loadJSON, ago, num, esc, deltaHTML, typeBadge, img, share, SHARE_ICON,
} from './common.js';

const AD_EVERY = 25;
const PERS = ['live', 'day', 'week', 'month', 'acct']; // acct = 인스타그램 핫한 계정
const MAX_ALL = 200;
const MAX_CAT = 50;

const q = new URLSearchParams(location.search);
const st = {
  c: COUNTRIES.some((x) => x.code === q.get('c')) ? q.get('c') : localGet('country') || guessCountry(),
  p: ['ig', 'kw'].includes(q.get('p')) ? q.get('p') : 'yt',
  kw: q.get('kw') || '',
  cat: CATS.includes(q.get('cat')) ? q.get('cat') : '전체',
  per: PERS.includes(q.get('per')) ? q.get('per') : 'live',
};
if (st.p !== 'ig' && st.per === 'acct') st.per = 'live';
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
  const before = fileOf();
  st.p = b.dataset.p;
  if (st.p !== 'ig' && st.per === 'acct') st.per = 'live'; // 핫한 계정은 인스타그램 전용
  if (fileOf() !== before) load(); // 검색어 탭·핫한 계정은 데이터 파일이 다르다
  else render();
  scrollTo0();
};
$('kwchips').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  st.kw = b.dataset.kw;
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

const fileOf = () =>
  st.p === 'kw' ? `${st.c}-keywords` : st.per === 'acct' ? `${st.c}-igaccounts` : st.per === 'live' ? st.c : `${st.c}-${st.per}`;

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
  if (st.p === 'kw') { if (st.kw) params.set('kw', st.kw); return `?${params}`; }
  if (st.per !== 'live') params.set('per', st.per);
  if (catOf() !== '전체') params.set('cat', catOf());
  return `?${params}`;
}

// 실제로 적용되는 카테고리 (인스타그램은 항상 전체)
const catOf = () => (st.p === 'yt' ? st.cat : '전체');

const PER_NOTE = {
  live: { yt: '최근 3시간 동안 조회수가 가장 많이 늘어난 영상 순위예요.', ig: '주요 계정 게시물 중 최근 3시간 동안 조회수가 가장 많이 늘어난 순위예요.' },
  day: '최근 24시간 동안 조회수가 가장 많이 늘어난 순위예요.',
  week: '최근 7일 동안 조회수가 가장 많이 늘어난 순위예요.',
  month: '최근 30일 동안 조회수가 가장 많이 늘어난 순위예요.',
};

function render() {
  const country = COUNTRIES.find((x) => x.code === st.c);
  $('country').value = st.c;
  $('flag').textContent = country.flag;
  for (const b of $('tabs').children) b.setAttribute('aria-selected', b.dataset.p === st.p);
  // 인스타그램은 계정 단위 분류라 카테고리가 정확하지 않아 전체 순위만 보여준다
  $('chips').hidden = st.p !== 'yt';
  $('periods').hidden = st.p === 'kw';
  $('kwchips').hidden = st.p !== 'kw';
  $('per-acct').hidden = st.p !== 'ig';
  if (st.per === 'acct') $('chips').hidden = true;
  for (const b of $('chips').children) b.setAttribute('aria-pressed', b.dataset.cat === st.cat);
  for (const b of $('periods').children) b.setAttribute('aria-pressed', b.dataset.per === st.per);

  history.replaceState(null, '', urlFor());
  document.title = st.p === 'kw' ? `${country.name} 지금 뜨는 검색어 · Killi Chart` : st.per === 'acct' ? `${country.name} 인스타그램 핫한 계정 · Killi Chart` : `${country.name} 실시간 ${st.p === 'ig' ? '인스타그램' : '유튜브'} 순위 · Killi Chart`;

  $('updated').textContent = data ? `${ago(data.updatedAt)} 갱신` : '';
  $('note').textContent = st.p === 'kw' ? KW_NOTE : st.per === 'acct' ? acctNote() : st.per === 'live' ? PER_NOTE.live[st.p] : PER_NOTE[st.per];

  if (!data) {
    $('content').innerHTML = '<p class="empty">순위를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.</p>';
    return;
  }
  $('content').innerHTML = st.p === 'kw' ? renderKw() : st.per === 'acct' ? renderAccounts() : renderList(st.p);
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
  if (!items.length) return '<p class="empty">아직 이 카테고리에 순위가 없어요.</p>';
  let html = '<ol class="list">';
  items.forEach((x, i) => {
    if (i > 0 && i % AD_EVERY === 0) {
      // 25위마다 인피드 광고 (ads.js가 AdSense 승인 후 채운다. 비어 있으면 숨김)
      html += '<li class="ad-banner" data-ad="feed"></li>';
    }
    // 채널명 · 업로드 시점 · 순위 기준 숫자
    // 실시간 탭은 총 조회수, 오늘·이번 주·이번 달 탭은 순위 기준인 그 기간 증가분을 보여준다
    const author = p === 'yt' ? x.author : x.author || x.username;
    const figure = st.per === 'live'
      ? `${x.est ? '추정 ' : ''}조회수 ${num(x.views)}`
      : `<b class="gain">${PER_GAIN[st.per]} +${num(x.gain)}</b>`;
    const meta = [author && esc(author), ago(x.publishedAt), figure].filter(Boolean).join(' · ');
    html += `<li><a class="card" href="${link(p, x)}">
      <div class="rank"><span class="n">${x.r}</span>${deltaHTML(x.d, x.n)}</div>
      <div class="thumb ${p === 'ig' ? 'sq' : ''}">${img(x.thumb)}${typeBadge(p, x)}</div>
      <div class="info"><p class="title">${esc(x.title) || '(내용 없음)'}</p><div class="sub wrap2">${meta}</div></div>
    </a></li>`;
  });
  html += `</ol><p class="end">${items.length}위까지 모두 봤어요</p>`;
  return html;
}


const PER_GAIN = { day: '오늘', week: '이번 주', month: '이번 달' };

// ---------- 인스타그램 핫한 계정 ----------
function acctNote() {
  const d = data?.coveredDays;
  const base = '최근 7일 동안 팔로워가 가장 많이 늘어난 계정이에요. (킬리차트가 추적하는 주요 계정 기준)';
  return d != null && d < 7 ? `${base} 팔로워 기록을 모으는 중이라 지금은 최근 ${Math.max(d, 0).toFixed(1).replace('.0', '')}일 기준이에요.` : base;
}

function renderAccounts() {
  const list = data.accounts || [];
  if (!list.length) return '<p class="empty">팔로워 기록을 모으는 중이에요. 잠시 뒤 다시 확인해 주세요.</p>';
  let html = '<ol class="list">';
  list.forEach((a, i) => {
    if (i > 0 && i % AD_EVERY === 0) html += '<li class="ad-banner" data-ad="feed"></li>';
    const sign = a.gain > 0 ? '+' : a.gain < 0 ? '−' : '';
    html += `<li><a class="card acct" href="${esc(a.url)}" target="_blank" rel="noopener">
      <div class="rank"><span class="n">${a.rank}</span></div>
      <div class="avatar">${a.avatar ? img(a.avatar, a.name) : ''}</div>
      <div class="info"><p class="title">${esc(a.name)}</p>
        <div class="sub">@${esc(a.u)} · 팔로워 ${num(a.followers)}</div>
        <div class="sub">7일 동안 <b class="gain${a.gain < 0 ? ' down' : ''}">${sign}${num(Math.abs(a.gain))}</b>${a.pct ? ` (${sign}${(Math.abs(a.pct) * 100).toFixed(2)}%)` : ''}</div></div>
    </a></li>`;
  });
  return html + `</ol><p class="end">${list.length}개 계정을 모두 봤어요</p>`;
}

// ---------- 검색어 탭 ----------
const KW_NOTE = '구글에서 지금 급상승 중인 검색어예요. 검색어를 누르면 유튜브에서 최근 24시간 안에 올라온 영상을 조회수 순으로 보여줘요.';

function renderKw() {
  const kws = data.keywords || [];
  if (!kws.length) {
    $('kwchips').innerHTML = '';
    return '<p class="empty">지금은 급상승 검색어를 불러오지 못했어요. 잠시 뒤 다시 확인해 주세요.</p>';
  }
  const cur = kws.find((k) => k.q === st.kw) || kws[0];
  st.kw = cur.q;
  history.replaceState(null, '', urlFor());
  $('kwchips').innerHTML = kws.map((k, i) =>
    `<button data-kw="${esc(k.q)}" aria-pressed="${k.q === cur.q}"><b>${i + 1}</b> ${esc(k.q)}${k.traffic ? ` <small>${esc(k.traffic)}</small>` : ''}</button>`).join('');
  const items = (cur.items || []).slice(0, MAX_ALL);
  if (!items.length) {
    return cur.searchedAt
      ? '<p class="empty">최근 24시간 안에 이 검색어로 올라온 영상이 없어요.</p>'
      : '<p class="empty">이 검색어의 영상을 불러오는 중이에요. 잠시 뒤 다시 확인해 주세요.</p>';
  }
  let html = `<p class="kw-head"><b>‘${esc(cur.q)}’</b> 최근 24시간 영상${cur.searchedAt ? ` · ${ago(cur.searchedAt)} 검색` : ''}</p><ol class="list">`;
  items.forEach((x, i) => {
    if (i > 0 && i % AD_EVERY === 0) html += '<li class="ad-banner" data-ad="feed"></li>';
    const meta = [x.author && esc(x.author), ago(x.publishedAt), `조회수 ${num(x.views)}`].filter(Boolean).join(' · ');
    html += `<li><a class="card" href="item.html?c=${st.c}&p=yt&kw=${encodeURIComponent(cur.q)}&id=${encodeURIComponent(x.id)}">
      <div class="rank"><span class="n">${x.rank}</span></div>
      <div class="thumb">${img(x.thumb)}${typeBadge('yt', x)}</div>
      <div class="info"><p class="title">${esc(x.title) || '(내용 없음)'}</p><div class="sub wrap2">${meta}</div></div>
    </a></li>`;
  });
  return html + `</ol><p class="end">${items.length}위까지 모두 봤어요</p>`;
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
  if (pulled) load(true);
});

document.addEventListener('visibilitychange', () => { if (!document.hidden) load(true); });
setInterval(() => load(true), 5 * 60e3);

function localGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localSet(k, v) { try { localStorage.setItem(k, v); } catch {} }

load();
