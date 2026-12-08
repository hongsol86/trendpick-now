// 홈 화면에 추가: 서비스 워커 등록 + 상세 화면(지표와 광고 사이)에 작은 안내 카드
(() => {
  if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

  const KEY = 'a2hs-dismissed';
  const T = {
    ko: { title: '홈 화면에 Killi Chart 추가', app: '앱처럼 바로 열 수 있어요', add: '추가', ios: '공유 버튼 ⬆︎ → "홈 화면에 추가"를 눌러 주세요', close: '닫기' },
    en: { title: 'Add Killi Chart to your home screen', app: 'Open it in one tap, like an app', add: 'Add', ios: 'Tap Share ⬆︎ → "Add to Home Screen"', close: 'Close' },
    ja: { title: 'Killi Chartをホーム画面に追加', app: 'アプリのようにすぐ開けます', add: '追加', ios: '共有ボタン ⬆︎ →「ホーム画面に追加」をタップしてください', close: '閉じる' },
  };
  const HIDE_MS = 864e5; // 닫으면 1일 동안 숨김
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
  let deferred = null;
  let slot = null;

  const hidden = () => { try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < HIDE_MS; } catch { return false; } };

  const render = () => {
    if (!slot || standalone || hidden()) return;
    let text, action = '';
    const L = T[document.documentElement.lang] || T.ko;
    if (deferred) { text = L.app; action = `<button class="go">${L.add}</button>`; }
    else if (ios) text = L.ios;
    else return; // 설치를 지원하지 않는 브라우저에는 보여주지 않는다
    slot.innerHTML = `<div class="a2hs">
        <img src="icon-192.png" alt="" width="36" height="36">
        <div class="t"><b>${L.title}</b><span>${text}</span></div>
        ${action}
        <button class="x" aria-label="${L.close}">✕</button>
      </div>`;
    slot.querySelector('.x').onclick = () => { slot.innerHTML = ''; try { localStorage.setItem(KEY, String(Date.now())); } catch {} };
    slot.querySelector('.go')?.addEventListener('click', async () => {
      deferred.prompt();
      await deferred.userChoice.catch(() => {});
      deferred = null;
      slot.innerHTML = '';
    });
  };

  // 안드로이드 크롬 등: 브라우저가 설치 창을 띄워 준다 (이벤트가 화면 그린 뒤에 와도 다시 그린다)
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; render(); });
  addEventListener('appinstalled', () => { if (slot) slot.innerHTML = ''; });

  window.KilliA2HS = { mount(el) { slot = el; render(); } };
})();
