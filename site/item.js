import { COUNTRIES, loadJSON, ago, num, esc, img, share, SHARE_ICON } from './common.js';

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

const TZ = { KR: 'Asia/Seoul', JP: 'Asia/Tokyo', US: 'America/New_York' };

(async () => {
  let live, day, period, hist;
  try {
    [live, day, period, hist] = await Promise.all([
      loadJSON(c),
      loadJSON(`${c}-day`).catch(() => ({})),
      per && per !== 'day' ? loadJSON(`${c}-${per}`).catch(() => ({})) : Promise.resolve(null),
      loadJSON(`hist-${c}`).catch(() => ({})),
    ]);
  } catch {
    $('content').innerHTML = '<p class="empty">불러오지 못했어요.</p>';
    return;
  }
  const find = (d) => (d?.[p] || []).find((v) => v.id === id);
  const xLive = find(live), xDay = find(day), xPer = period ? find(period) : null;
  // 가장 최근 숫자를 가진 쪽을 기본으로 쓴다 (모두 같은 15분 실행에서 나온 값)
  const x = xPer || xDay || xLive;
  $('updated').textContent = `${ago(live.updatedAt)} 갱신`;
  if (!x) {
    $('content').innerHTML = `<p class="empty">지금은 순위 밖으로 내려간 게시물이에요.</p>
      <a class="btn ghost" href="${listUrl}">현재 순위 보기</a>`;
    return;
  }
  document.title = `${x.title || '게시물'} · 트렌드픽 나우`;
  const h = (hist[`${p}:${x.id}`] || []).filter((e) => e[3] != null);
  const author = p === 'yt' ? x.author : x.author || x.username;

  // ---------- 숫자 지표 ----------
  const ageH = Math.max((Date.now() - x.publishedAt) / 3600e3, 0.25);
  const views = x.views;
  const fan = p === 'yt' ? x.subs : x.followers;
  const pct = (a, b) => (a != null && b ? (a / b) * 100 : null);
  const fmtPct = (v) => (v == null ? '–' : (v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2)) + '%');
  const gains = [
    ['최근 3시간', xLive?.gain],
    ['오늘', xDay?.gain],
    ...(xPer ? [[PER_NAME[per], xPer.gain]] : []),
  ];
  const metrics = [
    ['좋아요', num(x.likes)],
    ['댓글', num(x.comments)],
    ['좋아요 비율', fmtPct(pct(x.likes, views)), '조회수 대비'],
    ['댓글 비율', fmtPct(pct(x.comments, views)), '조회수 대비'],
    ['시간당 평균', num(Math.round(views / ageH)), '게시 후 평균 조회수'],
    [p === 'yt' ? '구독자' : '팔로워', num(fan)],
    ...(fan ? [[p === 'yt' ? '구독자 대비 조회수' : '팔로워 대비 조회수', fmtPct(pct(views, fan))]] : []),
    ...(p === 'yt' && x.dur ? [['영상 길이', dur(x.dur)]] : []),
  ];

  $('content').innerHTML = `
    <a class="hero" href="${esc(x.url)}" target="_blank" rel="noopener" aria-label="${p === 'yt' ? '유튜브에서 재생' : '인스타그램에서 보기'}">
      ${img(p === 'yt' ? x.thumbLarge || x.thumb : x.thumb, x.title)}
      ${heroIcon(p, x)}
    </a>
    <h1>${esc(x.title) || '(내용 없음)'}</h1>
    <div class="sub">${ago(x.publishedAt)} 게시${author ? ` · <b class="author">${esc(author)}</b>` : ''}</div>

    <section class="kpi">
      <div class="kpi-main">
        <div class="l">${x.est ? '추정 조회수' : '조회수'}</div>
        <div class="v">${full(views)}</div>
      </div>
      <div class="kpi-gains">
        ${gains.map(([l, v]) => `<div><div class="l">${l} 증가</div><div class="g">${v == null ? '–' : '+' + num(v)}</div></div>`).join('')}
      </div>
    </section>
    ${x.est ? '<p class="sub wrap2" style="margin:-4px 2px 10px">사진·여러 장 게시물은 조회수가 공개되지 않아 좋아요 수로 추정했어요.</p>' : ''}

    <div class="panel"><h3>조회수 추이 <small>최근 24시간</small></h3>${lineChart(h)}</div>
    <div class="panel"><h3>오늘 시간대별 조회수 증가 <small>${TZ_NAME[c]} 기준</small></h3>${hourBars(h, TZ[c])}</div>

    <div class="metrics">
      ${metrics.map(([l, v, s]) => `<div class="m"><div class="l">${l}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`).join('')}
    </div>

    ${p === 'yt' ? '<div class="panel" id="comments"><h3>댓글</h3><ul class="comments" id="clist"></ul><p class="sub" id="cstate">댓글을 불러오는 중…</p></div>' : `<div class="panel"><h3>댓글 ${num(x.comments)}개</h3><p class="sub">인스타그램은 공식 API로 다른 계정의 댓글을 볼 수 없어요. 인스타그램에서 확인해 주세요.</p></div>`}`;
  if (p === 'yt') initComments(x.id, c);
})();

// 썸네일 위 아이콘: 영상(유튜브·릴스)은 재생 버튼, 인스타 사진·여러 장은 "보러 가기" 버튼
const PLAY_SVG = '<svg width="26" height="26" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>';
const PHOTO_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="1.8"/><path d="M21 15l-5-5L5 21"/></svg>';
const MULTI_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="7" width="14" height="14" rx="3"/><path d="M17 3H6a3 3 0 0 0-3 3v11"/></svg>';
const ARROW_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M8 7h9v9"/></svg>';
function heroIcon(p, x) {
  if (p === 'yt' || x.type === 'reel' || x.type === 'video') return `<span class="play ${p}">${PLAY_SVG}</span>`;
  const multi = x.type === 'carousel';
  return `<span class="open-ig">${multi ? MULTI_SVG : PHOTO_SVG}<span>${multi ? '여러 장 보기' : '게시물 보기'}</span>${ARROW_SVG}</span>`;
}

const TZ_NAME = { KR: '한국 시간', JP: '일본 시간', US: '미국 동부 시간' };
const full = (n) => (n == null ? '–' : Math.round(n).toLocaleString('ko-KR') + '회');
function dur(s) {
  const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`;
}
const NO_DATA = '<p class="sub wrap2">데이터를 모으는 중이에요. 15분마다 점이 하나씩 늘어나요.</p>';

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

// 조회수 누적 선 그래프 (SVG). h = [[초, 점수, 순위, 조회수], ...]
function lineChart(h) {
  if (h.length < 2) return NO_DATA;
  const W = 320, H = 120, PL = 4, PR = 4, PT = 8, PB = 8;
  const t0 = h[0][0], t1 = h[h.length - 1][0];
  const vals = h.map((e) => e[3]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi === lo) { hi += 1; lo -= 1; }
  const xs = (t) => PL + ((t - t0) / Math.max(t1 - t0, 1)) * (W - PL - PR);
  const ys = (v) => PT + (1 - (v - lo) / (hi - lo)) * (H - PT - PB);
  const pts = h.map((e) => `${xs(e[0]).toFixed(1)},${ys(e[3]).toFixed(1)}`);
  const area = `M${pts[0]} L${pts.join(' L')} L${xs(t1).toFixed(1)},${H - PB} L${xs(t0).toFixed(1)},${H - PB} Z`;
  const last = h[h.length - 1];
  const tf = (t) => new Date(t * 1000).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit', timeZone: TZ[c] });
  return `<div class="chart-wrap">
    <div class="y-lab top">${num(hi)}</div><div class="y-lab bot">${num(lo)}</div>
    <svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="최근 24시간 조회수 추이">
      <defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".28"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
      <line x1="0" x2="${W}" y1="${PT}" y2="${PT}" class="grid"/><line x1="0" x2="${W}" y1="${H - PB}" y2="${H - PB}" class="grid"/>
      <path d="${area}" fill="url(#ga)"/>
      <polyline points="${pts.join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2.4" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>
    </svg>
    <span class="dot" style="left:${(xs(last[0]) / W) * 100}%;top:${(ys(last[3]) / H) * 100}%"></span>
  </div>
  <div class="x-lab"><span>${tf(t0)}</span><span>지금</span></div>
  <div class="sub">24시간 동안 +${num(last[3] - h[0][3])} (${tf(t0)} 이후)</div>`;
}

// 오늘(현지 자정 이후) 시간대별 조회수 증가 막대 그래프
function hourBars(h, tz) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  const parts = (t) => Object.fromEntries(fmt.formatToParts(new Date(t * 1000)).map((x) => [x.type, x.value]));
  const today = (() => { const q = parts(Date.now() / 1000); return `${q.year}-${q.month}-${q.day}`; })();
  const nowHour = +parts(Date.now() / 1000).hour;
  const buckets = Array(24).fill(null);
  for (let i = 1; i < h.length; i++) {
    const q = parts(h[i][0]);
    if (`${q.year}-${q.month}-${q.day}` !== today) continue;
    const d = Math.max(0, h[i][3] - h[i - 1][3]);
    buckets[+q.hour] = (buckets[+q.hour] || 0) + d;
  }
  if (!buckets.some((v) => v != null)) return NO_DATA;
  const max = Math.max(...buckets.map((v) => v || 0), 1);
  const best = buckets.indexOf(Math.max(...buckets.map((v) => v ?? -1)));
  const bars = buckets.slice(0, nowHour + 1).map((v, i) =>
    `<div class="bar-col${i === best ? ' best' : ''}" title="${i}시 +${num(v || 0)}"><div class="hbar" style="height:${v ? Math.max(3, (v / max) * 100) : 0}%"></div></div>`).join('');
  return `<div class="bars" style="--n:${nowHour + 1}">${bars}</div>
    <div class="x-lab"><span>0시</span>${nowHour >= 12 ? '<span>12시</span>' : ''}<span>${nowHour}시</span></div>
    <div class="sub">가장 많이 늘어난 시간 ${best}시 (+${num(buckets[best])})</div>`;
}
