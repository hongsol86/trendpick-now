// Google AdSense. config.js에 adClient(ca-pub-…)가 있을 때만 동작한다.
// - 자동 광고(하단 앵커·전면 비네트)는 AdSense 화면에서 켜고 끈다. 여기서는 스크립트만 불러온다.
// - 직접 지정한 자리: 순위 목록 25위마다(adSlotFeed), 상세 화면 지표와 댓글 사이(adSlotDetail)
(() => {
  const cfg = window.TP_CONFIG || {};
  const client = cfg.adClient;
  const fill = () => {
    if (!client) return;
    document.querySelectorAll('[data-ad]:not([data-filled])').forEach((el) => {
      const slot = el.dataset.ad === 'feed' ? cfg.adSlotFeed : cfg.adSlotDetail;
      if (!slot) return;
      el.dataset.filled = '1';
      el.innerHTML = `<span class="ad-label">${{ en: 'Ad', ja: '広告' }[document.documentElement.lang] || '광고'}</span><ins class="adsbygoogle" style="display:block" data-ad-client="${client}" data-ad-slot="${slot}" data-ad-format="auto" data-full-width-responsive="true"></ins>`;
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch {}
    });
  };
  if (client && !document.querySelector('script[src*="adsbygoogle.js"]')) {
    const s = document.createElement('script');
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
    document.head.appendChild(s);
  }
  window.KilliAds = { fill };
})();
