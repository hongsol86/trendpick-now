import {
  COUNTRIES, CATS, guessCountry, loadJSON, ago, num, esc, deltaHTML, typeBadge, img, share, SHARE_ICON,
} from './common.js';

const q = new URLSearchParams(location.search);
const st = {
  c: COUNTRIES.some((x) => x.code === q.get('c')) ? q.get('c') : localGet('country') || guessCountry(),
  p: ['yt', 'ig', 'both'].includes(q.get('p')) ? q.get('p') : 'yt',
  cat: CATS.includes(q.get('cat')) ? q.get('cat') : '전체',
};
let data = null;

const $ = (id) => document.getElementById(id);
$('share').innerHTML = SHARE_ICON;
$('share').onclick = () => share(document.title);

$('countries').innerHTML = COUNTRIES.map(
  (x) => `<button data-c="${x.code}">${x.flag} ${x.name}</button>`,
).join('');
$('countries').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  st.c = b.dataset.c;
  localSet('country', st.c);
  load();
};
$('tabs').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  st.p = b.dataset.p;
  render();
};
$('chips').innerHTML = CATS.map((c) => `<button data-cat="${c}">${c}</button>`).join('');
$('chips').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  st.cat = b.dataset.cat;
  render();
};

async function load(fresh = false) {
  try {
    data = await loadJSON(st.c, fresh);
  } catch {
    data = null;
  }
  render();
}

function render() {
  for (const b of $('countries').children) b.setAttribute('aria-pressed', b.dataset.c === st.c);
  for (const b of $('tabs').children) b.setAttribute('aria-selected', b.dataset.p === st.p);
  for (const b of $('chips').children) b.setAttribute('aria-pressed', b.dataset.cat === st.cat);

  const params = new URLSearchParams({ c: st.c, p: st.p });
  if (st.cat !== '전체') params.set('cat', st.cat);
  history.replaceState(null, '', `?${params}`);
  const country = COUNTRIES.find((x) => x.code === st.c);
  document.title = `${country.name} 실시간 ${st.p === 'ig' ? '인스타' : st.p === 'yt' ? '유튜브' : '유튜브·인스타'} 순위 · 트렌드픽 나우`;

  $('updated').textContent = data ? `${ago(data.updatedAt)} 갱신` : '';
  $('note').textContent =
    st.p === 'yt' ? '지금 조회수·반응이 가장 빠르게 붙는 영상 순위예요.'
    : st.p === 'ig' ? '주요 계정의 최근 게시물 중 반응이 가장 빠르게 붙는 순서예요.'
    : '같은 나라, 두 플랫폼의 TOP 10을 나란히 비교해요.';

  if (!data) {
    $('content').innerHTML = '<p class="empty">순위를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.</p>';
    return;
  }
  $('content').innerHTML = st.p === 'both' ? renderDuo() : renderList(st.p);
}

function pick(p) {
  const all = data[p] || [];
  if (st.cat === '전체') return all.filter((x) => x.rank <= 100).map((x) => ({ ...x, r: x.rank, d: x.delta, n: x.isNew }));
  return all
    .filter((x) => x.cat === st.cat && x.crank)
    .sort((a, b) => a.crank - b.crank)
    .map((x) => ({ ...x, r: x.crank, d: x.cdelta, n: x.cnew }));
}

const link = (p, x) => `item.html?c=${st.c}&p=${p}&id=${encodeURIComponent(x.id)}`;

function renderList(p) {
  const items = pick(p);
  if (!items.length) return '<p class="empty">아직 이 카테고리에 순위가 없어요.</p>';
  return (
    '<ol class="list">' +
    items
      .map((x) => {
        const meta =
          p === 'yt'
            ? `${esc(x.author)} · ${ago(x.publishedAt)} · 조회수 ${num(x.views)}`
            : `${esc(x.author)} · ${ago(x.publishedAt)} · ${x.views != null ? '조회수 ' + num(x.views) : '좋아요 ' + num(x.likes)}`;
        return `<li><a class="card" href="${link(p, x)}">
          <div class="thumb ${p === 'ig' ? 'sq' : ''}">${img(x.thumb)}<span class="rk">${x.r}</span>${typeBadge(p, x)}</div>
          <div class="info">
            <div class="meta-top"><span class="pill">🔥 ${x.score}</span>${deltaHTML(x.d, x.n)}</div>
            <p class="title">${esc(x.title) || '(내용 없음)'}</p>
            <div class="sub wrap2">${meta}</div>
          </div>
        </a></li>`;
      })
      .join('') +
    '</ol>'
  );
}

function renderDuo() {
  const col = (p, color, label) => {
    const items = pick(p).slice(0, 10);
    return `<section><h2><span class="dot" style="background:${color}"></span>${label}</h2>${
      items.length
        ? items
            .map(
              (x) => `<a class="mini" href="${link(p, x)}">
                <div class="thumb ${p === 'ig' ? 'sq' : ''}">${img(x.thumb)}<span class="rk">${x.r}</span>${typeBadge(p, x)}</div>
                <div class="body"><p class="title">${esc(x.title) || '(내용 없음)'}</p><div class="sub">${esc(x.author)}</div></div>
              </a>`,
            )
            .join('')
        : '<p class="empty">순위 없음</p>'
    }</section>`;
  };
  return `<div class="duo">${col('yt', 'var(--yt)', '유튜브')}${col('ig', 'var(--ig)', '인스타그램')}</div>`;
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

// 탭을 다시 열었을 때와 5분마다 최신 순위로 갱신
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(true); });
setInterval(() => load(true), 5 * 60e3);

function localGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localSet(k, v) { try { localStorage.setItem(k, v); } catch {} }

load();
