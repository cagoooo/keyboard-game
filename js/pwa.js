/* pwa.js — Service Worker 註冊＋「有新版本」提示列
 * 規則：不自動換版（上課彈到一半不能被重新整理）；偵測到新版，等這一局結束後才在畫面上方提示，使用者按了才載入。
 * 版本號由 CI 蓋章；本機開發（版本號還是 __BUILD_VERSION__ 佔位符）不註冊 SW，並清掉殘留的。 */
(function () {
  'use strict';
  var meta = document.querySelector('meta[name="build-version"]');
  var PAGE_VER = meta ? meta.getAttribute('content') : '';
  var DEV = !PAGE_VER || PAGE_VER.indexOf('__') >= 0;
  var DEMO = /[?&]swdemo=1/.test(location.search);
  if (!('serviceWorker' in navigator)) return;
  if (DEV && !DEMO) {
    navigator.serviceWorker.getRegistrations().then(function (rs) { rs.forEach(function (r) { r.unregister(); }); }).catch(function () {});
    return;
  }

  var SW_REG = null, UPDATING = false, ANNOUNCED = '', HAD_CONTROLLER = !!navigator.serviceWorker.controller;
  var ACK_KEY = 'kbgame.ackver';
  function stamp(v) { return String(v || '').slice(0, 15); }                 // 2026.12.13-2050（時間前綴，可字串比大小）
  function newer(v) { return !!v && v.indexOf('__') < 0 && stamp(v) > stamp(PAGE_VER) && v !== sessionStorage.getItem(ACK_KEY); }
  function gameRunning() { try { return !!(window.__kb && window.__kb.G && window.__kb.G.run); } catch (e) { return false; } }

  function css() {
    if (document.getElementById('sw-update-css')) return;
    var s = document.createElement('style'); s.id = 'sw-update-css';
    s.textContent =
      '#sw-update-bar{position:fixed;left:50%;top:max(12px,env(safe-area-inset-top));transform:translateX(-50%);z-index:9999;display:flex;align-items:center;gap:12px;background:#2b2d42;color:#fff;padding:10px 12px 10px 18px;border-radius:999px;box-shadow:0 14px 34px -10px rgba(0,0,0,.55);font:600 clamp(15px,1.6vw,18px)/1.3 "Microsoft JhengHei","PingFang TC","Noto Sans TC",system-ui,sans-serif;width:max-content;max-width:calc(100vw - 24px);animation:swin .35s ease-out}' +
      '#sw-update-bar button{cursor:pointer;border:0;border-radius:999px;font:inherit;min-height:44px;touch-action:manipulation}' +
      '#sw-go{background:linear-gradient(135deg,#ffd166,#ff9f43);color:#3b2a00;padding:0 18px;font-weight:800}#sw-x{background:transparent;color:#c9ccdf;width:44px}' +
      '#sw-update-bar button:focus-visible{outline:3px solid #8ecbff;outline-offset:2px}#sw-sub{display:none;font-weight:500;color:#c9ccdf;font-size:.86em}' +
      '@keyframes swin{from{opacity:0;transform:translate(-50%,-12px)}to{opacity:1;transform:translate(-50%,0)}}' +
      '@media (max-width:560px){#sw-update-bar{left:12px;right:12px;top:max(12px,env(safe-area-inset-top));transform:none;width:auto;max-width:none;border-radius:20px;display:grid;grid-template-columns:1fr 44px;grid-template-areas:"msg x" "go go";gap:8px 6px;padding:14px 8px 12px 16px;animation:none}' +
      '#sw-msg{grid-area:msg}#sw-sub{display:block}#sw-x{grid-area:x}#sw-go{grid-area:go;width:100%;min-height:48px}}' +
      '@media (prefers-reduced-motion:reduce){#sw-update-bar{animation:none}}';
    document.head.appendChild(s);
  }
  function showBar() {
    if (document.getElementById('sw-update-bar')) return;
    css();
    var b = document.createElement('div'); b.id = 'sw-update-bar'; b.setAttribute('role', 'status'); b.setAttribute('aria-live', 'polite');
    b.innerHTML = '<span id="sw-msg">✨ 鍵盤闖關有新版本<span id="sw-sub"><br>按下去重新整理，就能用到最新內容</span></span><button id="sw-go" type="button">重新整理載入</button><button id="sw-x" type="button" aria-label="先不要，關閉提示">✕</button>';
    document.body.appendChild(b);
    document.getElementById('sw-x').onclick = function () { b.remove(); };
    document.getElementById('sw-go').onclick = applyUpdate;
  }
  /* 等這一局結束再提示，才不會打斷正在上台的同學 */
  function announce(v) {
    if (DEMO) { showBar(); return; }
    if (ANNOUNCED === (v || '?')) return;
    ANNOUNCED = v || '?';
    (function wait() { if (gameRunning()) { setTimeout(wait, 2000); } else { showBar(); } })();
  }
  /* 點擊當下才查 reg.waiting：有就叫它接手，沒有就帶版本號網址重新載入（快取鍵不同，保證拿到新頁面） */
  function applyUpdate() {
    if (UPDATING) return; UPDATING = true;
    var go = document.getElementById('sw-update-bar'); if (go) go.remove();
    var target = ANNOUNCED && ANNOUNCED !== '?' ? ANNOUNCED : String(Date.now());
    try { sessionStorage.setItem(ACK_KEY, target); } catch (e) { /* ignore */ }
    function reloadNew() { location.replace(location.pathname + '?v=' + encodeURIComponent(target)); }
    if (!SW_REG) { reloadNew(); return; }
    // 新版 SW 可能還在下載：最多等 6 秒讓它進入 waiting，再叫它接手（接手後 controllerchange 會自動重新載入）
    var t0 = Date.now();
    (function poll() {
      if (SW_REG.waiting) {
        SW_REG.waiting.postMessage({ type: 'SKIP_WAITING' });
        setTimeout(reloadNew, 8000);                    // 保底：沒換手也用帶版本號的網址載入新頁面
      } else if (Date.now() - t0 > 6000) { reloadNew(); }
      else { if (!SW_REG.installing && Date.now() - t0 < 400) SW_REG.update().catch(function () {}); setTimeout(poll, 250); }
    })();
  }

  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
    SW_REG = reg;
    function check(w) {
      var ch = new MessageChannel();
      ch.port1.onmessage = function (ev) { var v = ev.data && ev.data.version; if (newer(v)) announce(v); };
      try { w.postMessage({ type: 'GET_VERSION' }, [ch.port2]); } catch (e) { announce('?'); }
    }
    if (reg.waiting && navigator.serviceWorker.controller) check(reg.waiting);
    reg.addEventListener('updatefound', function () {
      var nw = reg.installing; if (!nw) return;
      nw.addEventListener('statechange', function () { if (nw.state === 'installed' && navigator.serviceWorker.controller) check(nw); });
    });
    setInterval(function () { reg.update().catch(function () {}); }, 5 * 60 * 1000);
  }).catch(function () {});

  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (!HAD_CONTROLLER) { HAD_CONTROLLER = true; return; }          // 第一次安裝接管頁面不重整
    if (!UPDATING) return;                                            // 沒按「重新整理載入」就不自己重整
    if (sessionStorage.getItem('sw_reloaded')) return;
    sessionStorage.setItem('sw_reloaded', '1');
    setTimeout(function () { try { sessionStorage.removeItem('sw_reloaded'); } catch (e) { /* ignore */ } }, 4000);
    location.reload();
  });

  /* 備胎：version.json 輪詢（SW 事件沒觸發時也能發現新版） */
  function checkVer() {
    fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      if (d && newer(d.version)) { if (SW_REG) SW_REG.update().catch(function () {}); announce(d.version); }
    }).catch(function () {});
  }
  ['focus', 'online', 'pageshow'].forEach(function (ev) { window.addEventListener(ev, checkVer); });
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') checkVer(); });
  setTimeout(checkVer, 8000); setInterval(checkVer, 10 * 60 * 1000);
  if (DEMO) showBar();
})();
