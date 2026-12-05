import { COUNTRIES, PLATFORMS, loadJSON, ago, num, esc, deltaHTML, img, share, SHARE_ICON } from './common.js';

const q = new URLSearchParams(location.search);
const c = COUNTRIES.some((x) => x.code === q.get('c')) ? q.get('c') : 'KR';
const p = q.get('p') === 'ig' ? 'ig' : 'yt';
const id = q.get('id');
const per = ['day', 'week', 'month'].includes(q.get('per')) ? q.get('per') : null;
const PER_NAME = { day: '오늘', week: '이번 주', month: '이번 달' };
const $ = (i) => document.getElementById(i);

$('share').innerHTML = SHARE_ICON;
$('share').onclick = () => share(document.title);
const listUrl = `./?c=${c}&p=${p}${per ? '&per=' + per : ''}`;
$('back').href = listUrl;

(async () => {
  let data, hist;
  try {
    [data, hist] = await Promise.all([loadJSON(per ? `${c}-${per}` : c), loadJSON(`hist-${c}`).catch(() => ({}))]);
  } catch {
    $('content').innerHTML = '<p class="empty">불러오지 못했어요.</p>';
    return;
  }
  const x = (data[p] || []).find((v) => v.id === id);
  $('updated').textContent = `${ago(data.updatedAt)} 갱신`;
  if (!x) {
    $('content').innerHTML = `<p class="empty">지금은 순위 밖으로 내려간 게시물이에요.</p>
      <a class="btn ghost" href="${listUrl}">현재 순위 보기</a>`;
    return;
  }
  const country = COUNTRIES.find((v) => v.code === c);
  document.title = `${x.title || '게시물'} · ${country.name} ${PLATFORMS[p]} ${per ? PER_NAME[per] + ' ' : ''}${x.rank}위 · 트렌드픽 나우`;
  const h = hist[`${p}:${x.id}`] || [];
  const stats =
    p === 'yt'
      ? [['조회수', x.views], ['좋아요', x.likes], ['댓글', x.comments], [`${per ? PER_NAME[per] : '최근 3시간'} 증가`, x.gain]]
      : [[x.est ? '추정 조회수' : '조회수', x.views], ['좋아요', x.likes], ['댓글', x.comments], [`${per ? PER_NAME[per] : '최근 3시간'} 증가`, x.gain]];

  $('content').innerHTML = `
    <a class="hero" href="${esc(x.url)}" target="_blank" rel="noopener" aria-label="${p === 'yt' ? '유튜브에서 재생' : '인스타그램에서 보기'}">
      ${img(p === 'yt' ? x.thumbLarge || x.thumb : x.thumb, x.title)}
      <span class="play ${p}"><svg width="26" height="26" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg></span>
    </a>
    <h1>${esc(x.title) || '(내용 없음)'}</h1>
    <div class="sub">${ago(x.publishedAt)} 게시 · ${country.flag} ${country.name} ${PLATFORMS[p]} ${x.cat}</div>
    <div class="stats" style="grid-template-columns:repeat(3,1fr)">
      <div class="stat"><div class="v">${x.rank}위</div><div class="l">${per ? PER_NAME[per] : '실시간'} ${deltaHTML(x.delta, x.isNew)}</div></div>
      ${stats.slice(0, 2).map(([l, v]) => `<div class="stat"><div class="v">${num(v)}</div><div class="l">${l}</div></div>`).join('')}
    </div>
    <div class="stats" style="grid-template-columns:1fr 1fr;margin-top:-6px">
      ${stats.slice(2).map(([l, v]) => `<div class="stat"><div class="v">${num(v)}</div><div class="l">${l}</div></div>`).join('')}
    </div>
    <div class="panel"><h3>최근 24시간 실시간 순위</h3>${chart(h, 2, true)}</div>
    <a class="btn ghost" href="${listUrl}">${country.name} ${PLATFORMS[p]} 순위 전체 보기</a>
    ${p === 'yt' ? '<div class="panel" id="comments"><h3>댓글</h3><ul class="comments" id="clist"></ul><p class="sub" id="cstate">댓글을 불러오는 중…</p></div>' : `<div class="panel"><h3>댓글 ${num(x.comments)}개</h3><p class="sub">인스타그램은 공식 API로 다른 계정의 댓글을 볼 수 없어요. 인스타그램에서 확인해 주세요.</p></div>`}`;
  if (p === 'yt') initComments(x.id, c);
})();

// ---------- 댓글: 상세 화면을 열 때 유튜브에서 바로 가져온다 ----------
async function initComments(videoId, cc) {
  const key = window.TP_CONFIG?.ytKey;
  const list = $('clist');
  const state = $('cstate');
  const add = (items) => {
    list.insertAdjacentHTML('beforeend', items.map((m) =>
      `<li><div class="c-head"><b>${esc(m.author)}</b><span>${ago(m.at)} · 좋아요 ${num(m.likes)}${m.replies ? ` · 답글 ${num(m.replies)}` : ''}</span></div><p>${esc(m.text)}</p></li>`).join(''));
  };
  if (!key) {
    // 브라우저용 키가 아직 없으면 수집기가 모아 둔 인기 댓글을 보여준다
    const saved = (await loadJSON(`comments-${cc}`).catch(() => ({})))[videoId] || [];
    add(saved);
    state.textContent = saved.length ? '' : '아직 불러온 댓글이 없어요.';
    return;
  }
  let token = '';
  let order = 'relevance';
  const more = async () => {
    state.textContent = '불러오는 중…';
    const qs = new URLSearchParams({ part: 'snippet', videoId, order, maxResults: 20, textFormat: 'plainText', key });
    if (token) qs.set('pageToken', token);
    try {
      const r = await fetch(`https://www.googleapis.com/youtube/v3/commentThreads?${qs}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error?.errors?.[0]?.reason || r.status);
      add((j.items || []).map((it) => {
        const s = it.snippet.topLevelComment.snippet;
        return { author: s.authorDisplayName, text: s.textDisplay, likes: s.likeCount, at: Date.parse(s.publishedAt), replies: it.snippet.totalReplyCount };
      }));
      token = j.nextPageToken || '';
      if (!list.children.length) state.textContent = '아직 댓글이 없어요.';
      else if (token) state.innerHTML = '<button class="btn ghost" id="cmore" style="width:100%;margin:8px 0 0">댓글 더 보기</button>';
      else state.textContent = '마지막 댓글이에요.';
      $('cmore')?.addEventListener('click', more);
    } catch (e) {
      state.textContent = /commentsDisabled/.test(e.message) ? '댓글이 꺼진 영상이에요.' : '댓글을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    }
  };
  more();
}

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
