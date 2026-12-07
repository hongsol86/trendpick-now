// 홈 화면에 추가: 서비스 워커 등록 + (순위 화면에서만) 작은 안내 카드
(() => {
  if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const slot = document.getElementById('a2hs');
  if (standalone || !slot) return;
  const KEY = 'a2hs-dismissed';
  try { if (Date.now() - Number(localStorage.getItem(KEY) || 0) < 14 * 864e5) return; } catch {}

  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
  let deferred = null;

  const show = (text, actionLabel, onAction) => {
    slot.innerHTML = `<div class="a2hs">
        <img src="icon-192.png" alt="" width="36" height="36">
        <div class="t"><b>홈 화면에 Killi Chart 추가</b><span>${text}</span></div>
        ${actionLabel ? `<button class="go">${actionLabel}</button>` : ''}
        <button class="x" aria-label="닫기">✕</button>
      </div>`;
    slot.querySelector('.x').onclick = () => { slot.innerHTML = ''; try { localStorage.setItem(KEY, String(Date.now())); } catch {} };
    if (onAction) slot.querySelector('.go').onclick = onAction;
  };

  // 안드로이드 크롬 등: 브라우저가 설치 창을 띄워 준다
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    show('앱처럼 바로 열 수 있어요', '추가', async () => {
      deferred.prompt();
      await deferred.userChoice.catch(() => {});
      slot.innerHTML = '';
    });
  });
  addEventListener('appinstalled', () => { slot.innerHTML = ''; });

  // 아이폰 사파리: 설치 창이 없어서 방법을 알려 준다
  if (ios) show('공유 버튼 ⬆︎ → "홈 화면에 추가"를 눌러 주세요');
})();
