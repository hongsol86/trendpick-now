// 방문·클릭 기록 (Google Analytics 4). config.js에 gaId(G-…)가 있을 때만 동작한다.
// - 방문자 수, 페이지뷰, 유입 경로(어디서 링크를 타고 왔는지)는 GA4가 자동으로 모은다.
// - 버튼·카드 클릭은 아래 click 핸들러가 이벤트로 보낸다. 이벤트 이름과 값은 README의 "방문·클릭 기록" 표 참고.
// - 광고 클릭은 광고가 Google iframe 안에 있어 여기서 잴 수 없다. AdSense 보고서에서 확인한다.
(() => {
  const id = (window.TP_CONFIG || {}).gaId;
  // gaId가 없으면 아무것도 보내지 않는다 (로컬 테스트, 설정 전)
  window.KilliTrack = (name, params = {}) => {
    if (!id) return;
    window.gtag('event', name, params);
  };
  if (!id) return;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(s);

  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  window.gtag('js', new Date());
  // 처음 연 주소를 그대로 넘긴다. app.js가 곧 주소를 정리(replaceState)하면서 utm_… 꼬리표를 지우기 때문에
  // 쇼츠·릴스 설명란 링크의 utm 값이 사라지지 않도록 미리 붙잡아 둔다.
  window.gtag('config', id, {
    page_location: location.href,
    page_referrer: document.referrer || undefined,
    app_mode: standalone ? 'home_screen' : 'browser',
  });

  const page = /item\.html/.test(location.pathname) ? 'detail' : /channel\.html/.test(location.pathname) ? 'channel' : /about\.html/.test(location.pathname) ? 'about' : /privacy\.html/.test(location.pathname) ? 'privacy' : 'list';
  const cur = () => {
    const p = new URLSearchParams(location.search);
    return { country: p.get('c') || '', period: p.get('per') || 'live', category: p.get('cat') || '전체' };
  };
  const track = window.KilliTrack;

  // 화면 어디를 눌렀는지 한곳에서 판별한다 (각 화면 코드를 건드리지 않아도 되게)
  document.addEventListener('click', (e) => {
    const el = e.target.closest('a,button');
    if (!el) return;
    const c = cur();
    const on = (sel) => el.matches(sel);

    if (on('#periods button')) return track('select_period', { period: el.dataset.per, country: c.country });
    if (on('#chips button')) return track('select_category', { category: el.dataset.cat, country: c.country });
    if (on('#fmt button')) return track('select_format', { format: el.dataset.fmt, country: c.country });
    if (on('#sortchips button')) return track('select_sort', { sort: el.dataset.sort, country: c.country });
    if (on('#tabs button')) return track('select_platform', { platform: el.dataset.p, country: c.country });
    if (on('#share')) return track('share', { page, country: c.country });
    if (on('#back')) return track('back_to_list', { country: c.country });
    if (on('.a2hs .go')) return track('a2hs_click', { page });
    if (on('.a2hs .x')) return track('a2hs_dismiss', { page });
    if (on('#cmore')) return track('comments_more', {});
    if (on('a[href^="privacy.html"]')) return track('open_privacy', { page });

    // 순위 카드 → 상세 화면
    if (on('a.card:not(.acct)')) {
      const li = el.closest('li');
      return track('select_item', {
        rank: Number(el.querySelector('.rank .n')?.textContent) || 0,
        position: li ? [...li.parentNode.children].filter((x) => !x.classList.contains('ad-banner')).indexOf(li) + 1 : 0,
        country: c.country, period: c.period, category: c.category,
        item_id: new URL(el.href).searchParams.get('id') || '',
      });
    }
    // 채널 상세 → 유튜브 채널로 나감
    if (on('a.yt-go')) return track('open_channel_youtube', { country: new URLSearchParams(location.search).get('c') || '' });
    // 채널 순위 카드 → 채널 상세 화면
    if (on('a.card.acct')) {
      return track('select_channel', {
        rank: Number(el.querySelector('.rank .n')?.textContent) || 0,
        country: c.country,
        sort: new URLSearchParams(location.search).get('sort') || 'gain',
      });
    }
    // 상세 화면 썸네일 → 유튜브 원본으로 나감
    if (on('a.hero')) {
      const p = new URLSearchParams(location.search);
      return track('open_original', { platform: p.get('p') || 'yt', country: p.get('c') || '', item_id: p.get('id') || '' });
    }
  }, true);

  // 국가 변경은 클릭이 아니라 change 이벤트
  document.addEventListener('change', (e) => {
    if (e.target.id === 'country') track('select_country', { country: e.target.value, page });
  }, true);

  addEventListener('appinstalled', () => track('app_installed', {}));
})();
