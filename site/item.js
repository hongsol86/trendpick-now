import { COUNTRIES, PLATFORMS, loadJSON, ago, num, esc, deltaHTML, img, share, SHARE_ICON } from './common.js';

const q = new URLSearchParams(location.search);
const c = COUNTRIES.some((x) => x.code === q.get('c')) ? q.get('c') : 'KR';
const p = q.get('p') === 'ig' ? 'ig' : 'yt';
const id = q.get('id');
const $ = (i) => document.getElementById(i);

$('share').innerHTML = SHARE_ICON;
$('share').onclick = () => share(document.title);
$('back').href = `./?c=${c}&p=${p}`;

(async () => {
  let data, hist, comments;
  try {
    [data, hist, comments] = await Promise.all([
      loadJSON(c),
      loadJSON(`hist-${c}`).catch(() => ({})),
      p === 'yt' ? loadJSON(`comments-${c}`).catch(() => ({})) : {},
    ]);
  } catch {
    $('content').innerHTML = '<p class="empty">불러오지 못했어요.</p>';
    return;
  }
  const x = (data[p] || []).find((v) => v.id === id);
  $('updated').textContent = `${ago(data.updatedAt)} 갱신`;
  if (!x) {
    $('content').innerHTML = `<p class="empty">지금은 순위 밖으로 내려간 게시물이에요.</p>
      <a class="btn ghost" href="./?c=${c}&p=${p}">현재 순위 보기</a>`;
    return;
  }
  const country = COUNTRIES.find((v) => v.code === c);
  document.title = `${x.title || x.author} · ${country.name} ${PLATFORMS[p]} ${x.rank}위 · 트렌드픽 나우`;
  const h = hist[`${p}:${x.id}`] || [];
  const stats =
    p === 'yt'
      ? [['조회수', x.views], ['좋아요', x.likes], ['댓글', x.comments], ['구독자', x.subs]]
      : [['조회수', x.views], ['좋아요', x.likes], ['댓글', x.comments], ['팔로워', x.followers]];

  $('content').innerHTML = `
    <div class="hero">${img(p === 'yt' ? x.thumbLarge || x.thumb : x.thumb, x.title)}</div>
    <h1>${esc(x.title) || '(내용 없음)'}</h1>
    <div class="sub">${esc(x.author)} · ${ago(x.publishedAt)} 게시 · ${country.flag} ${country.name} ${PLATFORMS[p]} ${x.cat}</div>
    <div class="stats">
      <div class="stat"><div class="v">${x.rank}위</div><div class="l">${deltaHTML(x.delta, x.isNew)}</div></div>
      <div class="stat"><div class="v" style="color:var(--accent)">${x.score}</div><div class="l">하이프 점수</div></div>
      ${stats.slice(0, 2).map(([l, v]) => `<div class="stat"><div class="v">${num(v)}</div><div class="l">${l}</div></div>`).join('')}
    </div>
    <div class="stats" style="grid-template-columns:1fr 1fr;margin-top:-6px">
      ${stats.slice(2).map(([l, v]) => `<div class="stat"><div class="v">${num(v)}</div><div class="l">${l}</div></div>`).join('')}
    </div>
    <div class="panel"><h3>최근 24시간 순위</h3>${chart(h, 2, true)}</div>
    ${commentsHTML(p, comments[x.id])}
    <a class="btn" href="${esc(x.url)}" target="_blank" rel="noopener">${p === 'yt' ? '유튜브에서 보기' : '인스타그램에서 보기'}</a>
    <a class="btn ghost" href="./?c=${c}&p=${p}">${country.name} ${PLATFORMS[p]} 순위 전체 보기</a>`;
})();

// 작은 선 그래프 (SVG). idx: 1=점수, 2=순위. invert=true면 1위가 위로.
function chart(h, idx, invert) {
  if (h.length < 2) return '<p class="sub">데이터를 모으는 중이에요. 15분마다 점이 하나씩 늘어나요.</p>';
  const W = 300, H = 90, P = 6;
  const t0 = h[0][0], t1 = h[h.length - 1][0];
  const vals = h.map((e) => e[idx]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi === lo) { hi += 1; lo -= 1; }
  const xs = (t) => P + ((t - t0) / Math.max(t1 - t0, 1)) * (W - 2 * P);
  const ys = (v) => {
    const r = (v - lo) / (hi - lo);
    return P + (invert ? r : 1 - r) * (H - 2 * P);
  };
  const pts = h.map((e) => `${xs(e[0]).toFixed(1)},${ys(e[idx]).toFixed(1)}`).join(' ');
  const last = h[h.length - 1];
  const label = idx === 2 ? `${last[2]}위` : `${last[1]}점`;
  const range = idx === 2 ? `최고 ${Math.min(...vals)}위 · 최저 ${Math.max(...vals)}위` : `최고 ${Math.max(...vals)} · 최저 ${Math.min(...vals)}`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${label}">
    <polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2.2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
    <circle cx="${xs(last[0])}" cy="${ys(last[idx])}" r="3.5" fill="var(--accent)"/>
  </svg><div class="sub">지금 ${label} · ${range}</div>`;
}

function commentsHTML(p, list) {
  if (p !== 'yt') return '';
  if (!list?.length) return '<div class="panel"><h3>인기 댓글</h3><p class="sub">상위권 영상의 인기 댓글을 몇 시간마다 모아요. 아직 없거나 댓글이 꺼진 영상이에요.</p></div>';
  return `<div class="panel"><h3>인기 댓글</h3><ul class="comments">${list
    .map((m) => `<li><div class="c-head"><b>${esc(m.author)}</b><span>${ago(m.at)} · 좋아요 ${num(m.likes)}</span></div><p>${esc(m.text)}</p></li>`)
    .join('')}</ul></div>`;
}
