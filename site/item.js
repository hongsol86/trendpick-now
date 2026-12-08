import { COUNTRIES, loadJSON, ago, num, esc, img, share, SHARE_ICON } from './common.js';

const q = new URLSearchParams(location.search);
const c = COUNTRIES.some((x) => x.code === q.get('c')) ? q.get('c') : 'KR';
const p = q.get('p') === 'ig' ? 'ig' : 'yt';
const id = q.get('id');
const per = ['day', 'week', 'month'].includes(q.get('per')) ? q.get('per') : null;
const $ = (i) => document.getElementById(i);

$('share').innerHTML = SHARE_ICON;
$('share').onclick = () => share(document.title);
const listUrl = `./?c=${c}&p=${p}${per ? '&per=' + per : ''}`;
$('back').href = listUrl;


(async () => {
  let live, day, week, kwData;
  try {
    [live, day, week, kwData] = await Promise.all([
      loadJSON(c),
      loadJSON(`${c}-day`).catch(() => ({})),
      loadJSON(`${c}-week`).catch(() => ({})),
      q.get('kw') ? loadJSON(`${c}-keywords`).catch(() => ({})) : Promise.resolve(null),
    ]);
  } catch {
    $('content').innerHTML = '<p class="empty">불러오지 못했어요.</p>';
    return;
  }
  const find = (d) => (d?.[p] || []).find((v) => v.id === id);
  const xLive = find(live), xDay = find(day), xWeek = find(week);
  // 검색어 탭에서 들어온 영상은 순위 파일에 없을 수 있다 → 검색어 결과에서 찾는다
  const xKw = kwData?.keywords?.flatMap((k) => k.items || []).find((v) => v.id === id) || null;
  const x = xWeek || xDay || xLive || xKw;
  $('updated').textContent = `${ago(live.updatedAt)} 갱신`;
  if (!x) {
    $('content').innerHTML = `<p class="empty">지금은 순위 밖으로 내려간 게시물이에요.</p>
      <a class="btn ghost" href="${listUrl}">현재 순위 보기</a>`;
    return;
  }
  document.title = `${x.title || '게시물'} · Killi Chart`;
  const author = p === 'yt' ? x.author : x.author || x.username;
  const fan = p === 'yt' ? x.subs : x.followers;
  const views = x.views;
  const ageH = Math.max((Date.now() - x.publishedAt) / 3600e3, 0.25);

  // 시점별 증가분: 최근 3시간 ⊂ 오늘 ⊂ 이번 주 (겹치는 구간이라 바깥 값보다 크지 않게 맞춘다)
  const gW = xWeek?.gain ?? null;
  const gD = xDay?.gain != null ? (gW != null ? Math.min(xDay.gain, gW) : xDay.gain) : null;
  // 실시간 목록에 없더라도 3시간 안에 올라온 게시물은 조회수 전체가 최근 3시간 증가다
  const raw3 = xLive?.gain ?? (Date.now() - x.publishedAt <= 3 * 3600e3 ? views : null);
  const g3 = raw3 != null ? Math.min(raw3, gD ?? gW ?? Infinity) : null;
  const gains = [
    ['최근 3시간', raw3, 's1'],
    ['오늘', xDay?.gain, 's2'],
    ['이번 주', xWeek?.gain, 's3'],
  ];

  const meta = [`${ago(x.publishedAt)} 게시`];
  if (author) meta.push(`<b class="author">${esc(author)}</b>`);
  if (fan) meta.push(`${p === 'yt' ? '구독자' : '팔로워'} ${num(fan)}`);

  $('content').innerHTML = `
    <a class="hero" href="${esc(x.url)}" target="_blank" rel="noopener" aria-label="${p === 'yt' ? '유튜브에서 재생' : '인스타그램에서 보기'}">
      ${img(p === 'yt' ? x.thumbLarge || x.thumb : x.thumb, x.title)}
      ${heroIcon(p, x)}
      ${p === 'yt' && x.dur ? `<span class="dur">${dur(x.dur)}</span>` : ''}
    </a>
    <h1>${esc(x.title) || '(내용 없음)'}</h1>
    <div class="sub">${meta.join(' · ')}</div>

    <section class="kpi">
      <div class="kpi-main">
        <div class="l">${x.est ? '추정 조회수' : '총 조회수'}</div>
        <div class="v">${full(views)}</div>
      </div>
      ${stackBar(views, g3, gD, gW)}
      <div class="kpi-gains">
        ${gains.map(([l, v, s]) => `<div><div class="l"><i class="dot ${s}"></i>${l}</div><div class="g">${v == null ? '–' : '+' + num(v)}</div></div>`).join('')}
      </div>
    </section>
    ${x.est ? '<p class="sub wrap2" style="margin:-4px 2px 10px">사진·여러 장 게시물은 조회수가 공개되지 않아 좋아요 수로 추정했어요.</p>' : ''}

    <div class="metrics three">
      <div class="m main"><div class="l">시간당 평균</div><div class="v">${num(Math.round(views / ageH))}</div></div>
      <div class="m"><div class="l">좋아요</div><div class="v">${num(x.likes)}</div></div>
      <div class="m"><div class="l">댓글</div><div class="v">${num(x.comments)}</div></div>
    </div>

    <div id="a2hs"></div>
    <div class="ad-unit" data-ad="detail"></div>

    ${p === 'yt' ? '<div class="panel" id="comments"><h3>댓글</h3><ul class="comments" id="clist"></ul><p class="sub" id="cstate">댓글을 불러오는 중…</p></div>' : ''}`;
  if (p === 'yt') initComments(x.id, c);
  window.KilliA2HS?.mount(document.getElementById('a2hs'));
  window.KilliAds?.fill();
})();

// 시점별 증가분 누적 막대: 막대 전체 = 이번 주 증가, 안쪽부터 최근 3시간 · 오늘 · 이번 주 나머지
function stackBar(views, g3, gD, gW) {
  const total = gW ?? gD ?? g3;
  if (!total) return '';
  const segs = [
    ['s1', g3 ?? 0],
    ['s2', Math.max(0, (gD ?? g3 ?? 0) - (g3 ?? 0))],
    ['s3', Math.max(0, total - (gD ?? g3 ?? 0))],
  ].filter(([, v]) => v > 0);
  const s3 = total && g3 != null ? Math.round((g3 / total) * 100) : null;
  const sD = total && gD != null ? Math.round((gD / total) * 100) : null;
  const cap = s3 != null && sD != null ? `이번 주 증가분 중 최근 3시간 ${s3}% · 오늘 ${sD}%` : sD != null ? `이번 주 증가분 중 오늘 ${sD}%` : null;
  return `<div class="stack" role="img" aria-label="이번 주 증가 중 오늘과 최근 3시간 비중">
      ${segs.map(([s, v]) => `<span class="${s}" style="flex:${v}"></span>`).join('')}
    </div>
    ${cap ? `<div class="stack-cap">${cap}</div>` : ''}`;
}

// 썸네일 위 아이콘: 영상(유튜브·릴스)은 재생 버튼, 인스타 사진·여러 장은 "보러 가기" 버튼
const PLAY_SVG = '<svg width="26" height="26" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>';
const PHOTO_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="1.8"/><path d="M21 15l-5-5L5 21"/></svg>';
const MULTI_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="7" width="14" height="14" rx="3"/><path d="M17 3H6a3 3 0 0 0-3 3v11"/></svg>';
const ARROW_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M8 7h9v9"/></svg>';
function heroIcon(p, x) {
  if (p === 'yt' || x.type === 'reel' || x.type === 'video') return `<span class="play ${p}">${PLAY_SVG}</span>`;
  const multi = x.type === 'carousel';
  return `<span class="open-ig">${multi ? MULTI_SVG : PHOTO_SVG}<span>게시물 보기</span>${ARROW_SVG}</span>`;
}


const full = (n) => (n == null ? '–' : Math.round(n).toLocaleString('ko-KR') + '회');
function dur(s) {
  const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`;
}

// ---------- 댓글: 상세 화면을 열 때 유튜브에서 바로 가져온다 ----------
async function initComments(videoId, cc) {
  const key = window.TP_CONFIG?.ytKey;
  const list = $('clist');
  const state = $('cstate');
  const add = (items) => {
    list.insertAdjacentHTML('beforeend', items.map((m) =>
      `<li><div class="c-head"><b>${esc(m.author)}</b><span>${ago(m.at)} · 좋아요 ${num(m.likes)}${m.replies ? ` · 답글 ${num(m.replies)}` : ''}</span></div><p>${esc(m.text)}</p></li>`).join(''));
  };
  // 수집기가 모아 둔 인기 댓글 (브라우저용 키가 없거나 막혔을 때 대신 보여준다)
  const showSaved = async () => {
    const saved = (await loadJSON(`comments-${cc}`).catch(() => ({})))[videoId] || [];
    add(saved);
    state.textContent = saved.length ? '' : '아직 불러온 댓글이 없어요.';
  };
  if (!key) return showSaved();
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
      if (/commentsDisabled/.test(e.message)) { state.textContent = '댓글이 꺼진 영상이에요.'; return; }
      // 키 제한·한도 초과 등으로 실패하면 첫 화면에서는 모아 둔 인기 댓글로 대신한다
      if (!list.children.length) return showSaved();
      state.textContent = '댓글을 더 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.';
    }
  };
  more();
}
