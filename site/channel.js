// 채널 상세 화면: 채널 순위에서 누르면 열린다. 구독자·7일 증가·두 순위, 지금 순위에 오른 이 채널 영상, 유튜브로 가기.
import { isSeen } from './seen.js';
import { COUNTRIES, guessCountry, loadJSON, ago, num, esc, img, share, SHARE_ICON, t, setLang, getLang } from './common.js';

const q = new URLSearchParams(location.search);
const c = COUNTRIES.some((x) => x.code === q.get('c')) ? q.get('c') : guessCountry();
const id = q.get('id');
const sort = q.get('sort') === 'total' ? 'total' : 'gain';
const $ = (i) => document.getElementById(i);
setLang(c);

$('share').innerHTML = SHARE_ICON;
$('share').onclick = () => share(document.title);
const listUrl = `./?c=${c}&p=yt&per=acct${sort === 'total' ? '&sort=total' : ''}`;
$('back').href = listUrl;

(async () => {
  let chans, live, day, week;
  try {
    [chans, live, day, week] = await Promise.all([
      loadJSON(`${c}-ytchannels`),
      loadJSON(c).catch(() => ({})),
      loadJSON(`${c}-day`).catch(() => ({})),
      loadJSON(`${c}-week`).catch(() => ({})),
    ]);
  } catch {
    $('content').innerHTML = `<p class="empty">${t('itemFail')}</p>`;
    return;
  }
  $('updated').textContent = t('updated', ago(chans.updatedAt));
  const inGain = (chans.accounts || []).find((x) => x.id === id);
  const inTotal = (chans.byTotal || []).find((x) => x.id === id);
  const ch = inGain || inTotal;
  if (!ch) {
    $('content').innerHTML = `<p class="empty">${t('ch.gone')}</p><a class="btn ghost" href="${listUrl}">${t('ch.seeList')}</a>`;
    return;
  }
  document.title = `${ch.name || t('ch.channel')} · Killi Chart`;
  const sign = ch.gain > 0 ? '+' : ch.gain < 0 ? '−' : '';
  const full = (n) => Math.round(n).toLocaleString({ ko: 'ko-KR', en: 'en-US', ja: 'ja-JP' }[getLang()]);

  // 지금 순위(실시간·오늘·이번 주)에 오른 이 채널 영상: 같은 영상은 가장 높은 순위 하나만
  const vids = new Map();
  for (const [per, d] of [['live', live], ['day', day], ['week', week]])
    for (const v of d?.yt || [])
      if (v.ch === id && v.rank <= 200) {
        const old = vids.get(v.id);
        if (!old || v.rank < old.rank) vids.set(v.id, { ...v, per });
      }
  const list = [...vids.values()].sort((a, b) => a.rank - b.rank).slice(0, 10);

  $('content').innerHTML = `
    <section class="ch-head">
      <div class="ch-avatar">${ch.avatar ? img(ch.avatar, ch.name) : ''}</div>
      <div><h1>${esc(ch.name)}</h1>${ch.u ? `<div class="sub">${esc(ch.u)}</div>` : ''}</div>
    </section>

    <section class="kpi">
      <div class="kpi-main"><div class="l">${t('ch.subs')}</div><div class="v">${full(ch.followers)}</div></div>
      <div class="kpi-gains">
        <div><div class="l">${t('ch.gain7')}</div>
          ${ch.days != null && ch.days < 1 ? `<div class="g"><small>${t('gainRecording')}</small></div>` : ch.gain === 0 ? `<div class="g"><small>${t('gainUnder', num(10 ** (Math.floor(Math.log10(Math.max(ch.followers, 1000))) - 2)))}</small></div>` : `<div class="g${ch.gain < 0 ? ' down' : ''}">${sign}${num(Math.abs(ch.gain))}${ch.pct ? ` <small>(${sign}${(Math.abs(ch.pct) * 100).toFixed(2)}%)</small>` : ''}</div>`}</div>
      </div>
    </section>

    <div class="metrics">
      <div class="m"><div class="l">${t('ch.rankGain')}</div><div class="v">${t('ch.rankN', inGain?.rank)}</div></div>
      <div class="m"><div class="l">${t('ch.rankTotal')}</div><div class="v">${t('ch.rankN', inTotal?.rank)}</div></div>
    </div>

    <a class="btn yt-go" href="${esc(ch.url)}" target="_blank" rel="noopener">${t('ch.open')}</a>

    <div id="a2hs"></div>
    <div class="ad-unit" data-ad="detail"></div>

    <div class="panel"><h3>${t('ch.videos')}</h3>
      ${list.length ? `<ol class="list ch-vids">${list.map((v) => `<li><a class="card${isSeen(v.id) ? ' seen' : ''}${Date.now() - v.publishedAt < 864e5 ? ' recent' : ''}" href="item.html?c=${c}&p=yt${v.per !== 'live' ? '&per=' + v.per : ''}&id=${encodeURIComponent(v.id)}">
          <div class="thumb">${img(v.thumb)}</div>
          <div class="info"><p class="title">${esc(v.title) || t('noTitle')}</p><div class="sub">${t('per.' + v.per)} ${t('ch.rankN', v.rank)} · ${ago(v.publishedAt)}</div></div>
        </a></li>`).join('')}</ol>` : `<p class="sub">${t('ch.noVideos')}</p>`}
    </div>`;
  window.KilliA2HS?.mount(document.getElementById('a2hs'));
  window.KilliAds?.fill();
})();
