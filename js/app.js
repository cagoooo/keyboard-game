/* app.js — 鍵盤闖關：畫面、鍵盤、兩種玩法、接力、排行榜、老師區 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  /* ───────── 常數 ───────── */
  // 唱名顏色（Do Re Mi…各一色）；ink = 圓圈裡的字色
  var PAL = {
    1: { c: '#e53935', soft: '#ffd9d6', ink: '#fff' },
    2: { c: '#fb8c00', soft: '#ffe5c2', ink: '#fff' },
    3: { c: '#fdd835', soft: '#fff7c2', ink: '#4a3b00' },
    4: { c: '#43a047', soft: '#d7f0d9', ink: '#fff' },
    5: { c: '#00acc1', soft: '#cdf1f6', ink: '#fff' },
    6: { c: '#1e88e5', soft: '#d4e7fb', ink: '#fff' },
    7: { c: '#8e24aa', soft: '#ecd3f3', ink: '#fff' }
  };
  var SOL = ['Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
  var WHITE_PC = [0, 2, 4, 5, 7, 9, 11];
  var BLACK_LOWER = { 1: 1, 3: 2, 6: 4, 8: 5, 10: 6 };
  var NICKS = ['🐶 小狗', '🐱 小貓', '🐰 兔兔', '🐼 熊貓', '🦊 狐狸', '🐯 小虎', '🐸 青蛙', '🦄 獨角獸', '🐧 企鵝', '🐙 章魚', '🐢 烏龜', '🦁 獅子', '🐨 無尾熊', '🐻 小熊', '🐥 小雞', '🐬 海豚'];
  var FB_TEXT = { perfect: '很棒！', good: '不錯！', retry: '再試一次' };
  var KEY_SET = 'kbgame.settings.v1', KEY_CUSTOM = 'kbgame.custom.v1', KEY_BOARD = 'kbgame.board.v1', KEY_WORKS = 'kbgame.works.v1';

  /* ───────── 狀態 ───────── */
  var S = { level: null, mode: 'follow', speed: 0.8, label: 'num', relay: 0, wait: false, sound: true, player: null, fx: 'mid' };
  var G = { parsed: null, keyEls: {}, cols: {}, run: null, demoTimers: [], lit: {}, pendingThen: null, raf: 0 };
  var SESSION = null;
  var parseCache = {};

  function load(key, def) { try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? def : v; } catch (e) { return def; } }
  function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 私密模式等，忽略 */ } }
  function saveSettings() { save(KEY_SET, { speed: S.speed, label: S.label, mode: S.mode, relay: S.relay, wait: S.wait, sound: S.sound, fx: S.fx }); }
  (function restore() {
    var s = load(KEY_SET, {});
    if (s.speed >= 0.5 && s.speed <= 1) S.speed = s.speed;
    if (s.label) S.label = s.label;
    if (s.mode) S.mode = s.mode;
    if (s.relay) S.relay = s.relay;
    S.wait = !!s.wait;
    if (s.sound === false) S.sound = false;
    if (s.fx === 'low' || s.fx === 'mid' || s.fx === 'high') S.fx = s.fx;
    KbAudio.setEnabled(S.sound);
  })();

  /* ───────── 音高與標示 ───────── */
  function pc(semi) { return ((semi % 12) + 12) % 12; }
  function octOf(semi) { return Math.floor(semi / 12); }
  function isWhite(semi) { return WHITE_PC.indexOf(pc(semi)) >= 0; }
  function degOf(semi) {
    var p = pc(semi), i = WHITE_PC.indexOf(p);
    return i >= 0 ? { deg: i + 1, sharp: false } : { deg: BLACK_LOWER[p], sharp: true };
  }
  function midiOf(semi) {
    var t = G.parsed ? G.parsed.tonicPc : 0;
    return 60 + (t > 6 ? t - 12 : t) + semi;
  }
  function labelOf(semi) {
    var d = degOf(semi), text;
    if (S.label === 'sol') text = (d.sharp ? '♯' : '') + SOL[d.deg - 1];
    else if (S.label === 'note') text = TmdLite.PC_NAMES[((G.parsed ? G.parsed.tonicPc : 0) + pc(semi)) % 12];
    else text = (d.sharp ? '♯' : '') + d.deg;
    return { text: text, oct: octOf(semi), deg: d.deg };
  }
  function dots(n) { var s = ''; for (var i = 0; i < Math.abs(n); i++) s += '•'; return s; }
  function labelInner(semi) {
    var l = labelOf(semi);
    return (l.oct > 0 ? '<i class="od up">' + dots(l.oct) + '</i>' : '') + esc(l.text) + (l.oct < 0 ? '<i class="od dn">' + dots(l.oct) + '</i>' : '');
  }
  function colorVars(semi) {
    var p = PAL[degOf(semi).deg];
    return '--kc:' + p.c + ';--kc-soft:' + p.soft + ';--ink2:' + p.ink + ';';
  }

  /* ───────── 畫面切換 ───────── */
  function showScreen(id) {
    Array.prototype.forEach.call(document.querySelectorAll('.screen'), function (el) { el.classList.toggle('active', el.id === id); });
  }
  function openOv(id) { $(id).hidden = false; }
  function closeOv(id) { $(id).hidden = true; }

  /* ───────── 關卡 ───────── */
  function allLevels() {
    var custom = load(KEY_CUSTOM, []);
    var byId = {};
    custom.forEach(function (c) { byId[c.id] = c; });
    var out = KB_LEVELS.map(function (b) {
      var o = byId[b.id];
      if (o) return { id: b.id, title: o.title || b.title, emoji: b.emoji, blurb: '老師貼上的旋律', tmd: o.tmd, builtin: true, templateTmd: b.templateTmd };
      return b;
    });
    custom.forEach(function (c) {
      if (!KB_LEVELS.some(function (b) { return b.id === c.id; })) out.push({ id: c.id, title: c.title, emoji: '🎵', blurb: '老師自訂關卡', tmd: c.tmd, custom: true });
    });
    load(KEY_WORKS, []).forEach(function (w) {
      out.push({ id: w.id, title: w.title, emoji: '🎼', blurb: '同學作品', tmd: w.tmd, work: true, who: w.who });
    });
    return out;
  }
  function parseLevel(level) {
    if (!level.tmd) return null;
    var k = level.id + '|' + level.tmd;
    if (!parseCache[k]) parseCache[k] = TmdLite.parse(level.tmd);
    return parseCache[k];
  }
  function secondsInfo(p, speed) { return Math.round(p.totalQ * 60 / (p.bpm * speed)); }

  function renderLevels() {
    var grid = $('levelGrid'), wgrid = $('workGrid');
    grid.innerHTML = ''; wgrid.innerHTML = '';
    var newCard = document.createElement('button');
    newCard.type = 'button'; newCard.className = 'level-card new-work';
    newCard.innerHTML = '<span class="emoji">✏️</span><strong>我要作曲</strong><span class="meta">高年級・只用數字、休息、拉長</span><span class="blurb">自己排一段旋律，存成關卡，讓同學來挑戰！</span>';
    newCard.addEventListener('click', function () { KbAudio.ensure(); if (window.KbComposer) KbComposer.open(); });
    wgrid.appendChild(newCard);
    allLevels().forEach(function (lv) {
      var p = parseLevel(lv);
      var empty = !p || !p.notes.length;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'level-card' + (empty ? ' placeholder' : '');
      b.innerHTML = '<span class="emoji">' + lv.emoji + '</span><strong>' + esc(lv.title) + '</strong>' +
        '<span class="meta">' + (empty ? '等待旋律' : p.bars + ' 小節・' + p.notes.length + ' 個音・原速 ♩=' + Math.round(p.bpm)) + '</span>' +
        '<span class="blurb">' + esc(empty ? lv.blurb : (lv.work ? (lv.who || '同學作品') : lv.blurb)) + '</span>' +
        (empty ? '<span class="tag">老師貼上後開放</span>' : (lv.draft ? '<span class="tag">待核對・草稿</span>' : ''));
      b.addEventListener('click', function () { KbAudio.ensure(); empty ? openTeacher(lv) : openPrep(lv); });
      (lv.work ? wgrid : grid).appendChild(b);
    });
  }

  /* ───────── 準備面板 ───────── */
  function openPrep(lv) {
    S.level = lv;
    var p = parseLevel(lv);
    $('prepTitle').textContent = '〈' + lv.title + '〉';
    $('prepInfo').textContent = p.bars + ' 小節・' + p.notes.length + ' 個音・原速 ♩=' + Math.round(p.bpm) + '・大約 ' + secondsInfo(p, S.speed) + ' 秒';
    syncPrep();
    openOv('prep');
  }
  function syncPrep() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-mode]'), function (b) { b.classList.toggle('on', b.dataset.mode === S.mode); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-relay]'), function (b) { b.classList.toggle('on', +b.dataset.relay === S.relay); });
    $('speed').value = Math.round(S.speed * 100);
    $('speedVal').textContent = Math.round(S.speed * 100) + '%';
    $('wait').checked = S.wait;
    $('waitRow').style.display = S.mode === 'fall' ? '' : 'none';
    var p = S.level && parseLevel(S.level);
    if (p) {
      $('prepInfo').textContent = p.bars + ' 小節・' + p.notes.length + ' 個音・原速 ♩=' + Math.round(p.bpm) + '・大約 ' + secondsInfo(p, S.speed) + ' 秒';
      if (S.relay > 0) {
        var segs = TmdLite.splitBars(p, S.relay);
        $('relayInfo').textContent = '每位同學彈一段：' + segs.map(function (s, i) { return '第' + (i + 1) + '位 第' + s.startBar + '–' + s.endBar + '小節'; }).join('、') + '。';
      } else $('relayInfo').textContent = '一位同學從頭彈到尾。想讓更多同學上台，就選接力。';
    }
  }

  /* ───────── 鍵盤 ───────── */
  function buildKeyboard(semis) {
    var kbd = $('kbd');
    kbd.innerHTML = '';
    G.keyEls = {};
    var min = Math.min.apply(null, semis), max = Math.max.apply(null, semis);
    var lo = min; while (!isWhite(lo)) lo--;
    var hi = max; while (!isWhite(hi)) hi++;
    var whites = [];
    for (var s = lo; s <= hi; s++) if (isWhite(s)) whites.push(s);
    while (whites.length < 8) { var nx = whites[whites.length - 1] + 1; while (!isWhite(nx)) nx++; whites.push(nx); }
    var hasBlack = semis.some(function (x) { return !isWhite(x); });

    whites.forEach(function (sm) { kbd.appendChild(makeKey(sm, 'white')); });
    if (hasBlack) {
      for (var i = 0; i < whites.length - 1; i++) {
        if (whites[i + 1] - whites[i] === 2) {
          var k = makeKey(whites[i] + 1, 'black');
          kbd.appendChild(k);
        }
      }
    }
    positionBlackKeys();
  }
  function makeKey(semi, kind) {
    var k = document.createElement('div');
    k.className = 'key ' + kind;
    k.dataset.semi = semi;
    k.setAttribute('style', colorVars(semi));
    k.innerHTML = '<span class="lbl' + (labelOf(semi).text.length > 2 ? ' long' : '') + '">' + labelInner(semi) + '</span>';
    G.keyEls[semi] = k;
    return k;
  }
  function positionBlackKeys() {
    // 黑鍵位置要貼著白鍵的實際邊界，等版面算好後以實際像素量
    var kbd = $('kbd');
    var kr = kbd.getBoundingClientRect();
    if (!kr.width) return;
    var blacks = kbd.querySelectorAll('.key.black');
    Array.prototype.forEach.call(blacks, function (b) {
      var semi = +b.dataset.semi;
      var left = G.keyEls[semi - 1], right = G.keyEls[semi + 1];
      if (!left || !right) return;
      var lr = left.getBoundingClientRect(), rr = right.getBoundingClientRect();
      var cx = (lr.right + rr.left) / 2 - kr.left;
      var w = Math.min(lr.width, rr.width) * 0.62;
      b.style.left = (cx - w / 2) + 'px';
      b.style.width = w + 'px';
    });
  }
  function refreshLabels() {
    Object.keys(G.keyEls).forEach(function (sm) {
      var l = G.keyEls[sm].querySelector('.lbl');
      l.innerHTML = labelInner(+sm);
      l.classList.toggle('long', labelOf(+sm).text.length > 2);
    });
    if (G.run && G.run.refresh) G.run.refresh();
    Array.prototype.forEach.call(document.querySelectorAll('#labelSeg button'), function (b) { b.classList.toggle('on', b.dataset.label === S.label); });
  }
  function computeCols() {
    var stage = $('stage'), sr = stage.getBoundingClientRect();
    G.cols = {};
    Object.keys(G.keyEls).forEach(function (sm) {
      var r = G.keyEls[sm].getBoundingClientRect();
      G.cols[sm] = { cx: r.left + r.width / 2 - sr.left, w: r.width, black: !isWhite(+sm) };
    });
    var c = $('lane'), dpr = window.devicePixelRatio || 1;
    c.width = Math.round(stage.clientWidth * dpr); c.height = Math.round(stage.clientHeight * dpr);
    c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
    G.laneW = stage.clientWidth; G.laneH = stage.clientHeight;
  }
  function setLights(map) {
    Object.keys(G.keyEls).forEach(function (sm) { G.keyEls[sm].classList.toggle('lit', !!map[sm]); });
  }

  // 多點觸控：每一個 pointerdown 都獨立處理
  var downKeys = {};
  $('kbd').addEventListener('pointerdown', function (e) {
    var k = e.target.closest ? e.target.closest('.key') : null;
    if (!k) return;
    e.preventDefault();
    downKeys[e.pointerId] = k;
    k.classList.add('down');
    pressFx(k, e);
    pressKey(+k.dataset.semi, k);
  });
  window.addEventListener('pointermove', function (e) {
    var cur = downKeys[e.pointerId];
    if (!cur || G.run) return;
    var under = document.elementFromPoint(e.clientX, e.clientY);
    var k = under && under.closest ? under.closest('.key') : null;
    if (!k || k === cur) return;
    delete downKeys[e.pointerId];
    var still = Object.keys(downKeys).some(function (id) { return downKeys[id] === cur; });
    if (!still) cur.classList.remove('down');
    downKeys[e.pointerId] = k; k.classList.add('down');
    pressFx(k, e); pressKey(+k.dataset.semi, k);
  });
  function releasePointer(e) {
    var k = downKeys[e.pointerId];
    if (k) { delete downKeys[e.pointerId]; var still = Object.keys(downKeys).some(function (id) { return downKeys[id] === k; }); if (!still) k.classList.remove('down'); }
  }
  window.addEventListener('pointerup', releasePointer);
  window.addEventListener('pointercancel', releasePointer);

  /* ───────── 按鍵回饋（視覺＋觸覺）：水波、飄起的音符、按對的星星、按錯的柔和閃光 ───────── */
  var FX = document.createElement('div'); FX.id = 'fx'; document.body.appendChild(FX);
  function kc(el) { return (el && el.style.getPropertyValue('--kc')) || '#ff6b6b'; }
  function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* iOS Safari 不支援，忽略 */ } }
  function fxSpawn(txt, x, y, color, cls, dx) {
    if (FX.children.length > 24) FX.removeChild(FX.firstChild);
    var n = document.createElement('span');
    n.className = 'fx-item ' + cls; n.textContent = txt;
    n.style.cssText = 'left:' + x + 'px;top:' + y + 'px;color:' + color + ';--dx:' + (dx || 0) + 'px';
    FX.appendChild(n);
    setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 1000);
  }
  function ripple(el, e) {
    var rip = el.querySelector('.rip');
    if (!rip) { rip = document.createElement('span'); rip.className = 'rip'; el.appendChild(rip); }
    var r = el.getBoundingClientRect(), size = Math.max(r.width, r.height) * 1.3;
    var x = e && e.clientX != null ? e.clientX - r.left : r.width / 2, y = e && e.clientY != null ? e.clientY - r.top : r.height / 2;
    var w = document.createElement('i');
    w.style.cssText = 'left:' + (x - size / 2) + 'px;top:' + (y - size / 2) + 'px;width:' + size + 'px;height:' + size + 'px';
    rip.appendChild(w);
    setTimeout(function () { if (w.parentNode) w.parentNode.removeChild(w); }, 600);
  }
  /** 按下：精簡＝只有琴鍵下沉染色；標準＝再加水波＋偶爾一個音符；華麗＝水波＋每次都飄音符 */
  function pressFx(el, e) {
    if (S.fx === 'low') return;
    ripple(el, e);
    if (S.fx === 'high' || Math.random() < 0.4) {
      var r = el.getBoundingClientRect();
      fxSpawn(Math.random() < .5 ? '♪' : '♫', r.left + r.width / 2, r.top + 6, kc(el), 'note', (Math.random() - .5) * 40);
    }
    vibrate(8);
  }
  /** 按對：標準 3 顆星、華麗 5 顆星、精簡只有亮一下；按錯：淡紫色柔和閃光 */
  function resultFx(el, ok) {
    if (!el) return;
    if (ok) {
      if (S.fx === 'low') { vibrate([10, 25, 14]); return; }
      var r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + 10;
      var spark = S.fx === 'high' ? ['✨', '★', '✦', '✨', '★'] : ['✨', '★', '✦'];
      for (var i = 0; i < spark.length; i++) fxSpawn(spark[i], cx, cy, i % 2 ? '#ffb400' : kc(el), 'spark', (i - (spark.length - 1) / 2) * 38);
      vibrate([10, 25, 14]);
    } else {
      flash(el, 'wrong', 380);
      vibrate(30);
    }
  }

  function pressKey(semi, el) {
    KbAudio.play(midiOf(semi), 0.7, 0.85);
    if (G.run) G.run.press(semi, el);
  }

  /* ───────── 回饋與 HUD ───────── */
  var fbTimer = 0;
  function feedback(kind, text) {
    var el = $('fb');
    el.className = 'fb ' + kind;
    el.textContent = text || FB_TEXT[kind];
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(fbTimer);
  }
  function flash(el, cls, ms) { if (!el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(function () { el.classList.remove(cls); }, ms); }
  function newStats(total) { return { perfect: 0, good: 0, miss: 0, retries: 0, combo: 0, best: 0, points: 0, total: total, judged: 0 }; }
  function grade(st, g) {
    st.judged++;
    if (g === 'perfect') { st.perfect++; st.points += 3; st.combo++; }
    else if (g === 'good') { st.good++; st.points += 2; st.combo++; }
    else { st.miss++; st.combo = 0; }
    if (st.combo > st.best) st.best = st.combo;
  }
  function starsFor(st) {
    var r = st.total ? st.points / (3 * st.total) : 0;
    return r >= 0.85 ? 3 : r >= 0.55 ? 2 : 1; // 至少 1 顆星，不設失敗
  }
  function hud(st) {
    $('comboN').textContent = st.combo;
    flash($('combo'), 'bump', 180);
    $('progBar').style.width = (st.total ? (100 * st.judged / st.total) : 0) + '%';
    var n = st.judged ? starsFor(st) : 0;
    Array.prototype.forEach.call($('starsLive').children, function (s, i) { s.classList.toggle('on', i < n); });
  }
  function hudReset() { hud(newStats(1)); $('progBar').style.width = '0'; }
  function gradeFeedback(st, g) {
    if (st.combo > 0 && st.combo % 5 === 0) feedback('combo', '連擊 ' + st.combo + '！🔥');
    else feedback(g);
  }

  /* ───────── 玩法 A：亮燈跟彈 ───────── */
  function FollowRun(notes, onEnd) {
    var st = newStats(notes.length), idx = 0, wrong = 0, ended = false;
    function ribbon() {
      var r = $('ribbon'), html = '';
      var narrow = window.innerWidth < 700, behind = narrow ? 1 : 2, ahead = narrow ? 3 : 6;
      for (var i = Math.max(0, idx - behind); i < Math.min(notes.length, idx + ahead + 1); i++) {
        var sm = notes[i].semi, cls = i < idx ? 'done' : i === idx ? 'cur' : '';
        html += '<div class="rchip ' + cls + '" style="' + colorVars(sm) + '">' + labelInner(sm) + '</div>';
      }
      r.innerHTML = html;
      $('followCount').textContent = '第 ' + Math.min(idx + 1, notes.length) + ' / ' + notes.length + ' 個音';
    }
    function show() {
      var m = {}; m[notes[idx].semi] = true; setLights(m);
      ribbon();
    }
    return {
      st: st,
      start: function () { idx = 0; wrong = 0; ended = false; $('followPrompt').textContent = '輪到你了！按亮燈的鍵 👇'; show(); hudReset(); },
      refresh: function () { if (!ended) ribbon(); },
      press: function (semi, el) {
        if (ended) return;
        var cur = notes[idx];
        if (semi === cur.semi) {
          var g = wrong === 0 ? 'perfect' : 'good';
          grade(st, g); gradeFeedback(st, g); flash(el, 'ok', 350); resultFx(el, true);
          wrong = 0; idx++;
          hud(st);
          if (idx >= notes.length) {
            ended = true; setLights({}); $('followPrompt').textContent = '全部彈完了！🎉';
            setTimeout(function () { onEnd(st); }, 900);
          } else show();
        } else {
          wrong++; st.retries++; st.combo = 0;
          feedback('retry'); flash(el, 'shake', 300); resultFx(el, false); hud(st);
        }
      },
      stop: function () { ended = true; setLights({}); }
    };
  }

  /* ───────── 玩法 B：落下音符 ───────── */
  function FallRun(notes, onEnd) {
    var spq = 60 / (G.parsed.bpm * S.speed);
    var ns = notes.map(function (n) { return { semi: n.semi, t: n.t * spq, d: n.d * spq, state: 0, wrong: 0 }; });
    var st = newStats(ns.length);
    var TRAVEL = 3.0, WIN_PERFECT = 0.3, WIN_GOOD = 0.65;
    var t = ns[0].t - TRAVEL, last = performance.now(), held = false, ended = false, parts = [], rings = [];
    var ctx = $('lane').getContext('2d');

    function judgeY() { return G.laneH - 8; }
    function pps() { return judgeY() / TRAVEL; }
    function curT() { return held ? t : t + (performance.now() - last) / 1000; }

    function finishCheck() {
      if (ended) return;
      if (ns.every(function (n) { return n.state !== 0; })) {
        ended = true; setLights({});
        setTimeout(function () { onEnd(st); }, 900);
      }
    }
    function burst(semi, color, count) {
      var c = G.cols[semi]; if (!c) return;
      for (var i = 0; i < count; i++) {
        var a = Math.random() * Math.PI, sp = 120 + Math.random() * 260;
        parts.push({ x: c.cx, y: judgeY(), vx: Math.cos(a) * sp * (Math.random() < .5 ? -1 : 1), vy: -Math.sin(a) * sp, life: 0.7, color: color, r: 4 + Math.random() * 6 });
      }
    }
    function rr(x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    }
    function draw(dt) {
      var W = G.laneW, H = G.laneH, jy = judgeY(), pp = pps();
      ctx.clearRect(0, 0, W, H);
      // 欄位底色
      var colKeys = Object.keys(G.cols).filter(function (k) { return !G.cols[k].black; });
      colKeys.forEach(function (k, i) {
        var c = G.cols[k];
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.35)' : 'rgba(120,150,255,.07)';
        ctx.fillRect(c.cx - c.w / 2, 0, c.w, H);
      });
      // 判定線
      var gr = ctx.createLinearGradient(0, jy - 30, 0, jy + 8);
      gr.addColorStop(0, 'rgba(255,107,107,0)'); gr.addColorStop(1, 'rgba(255,107,107,.35)');
      ctx.fillStyle = gr; ctx.fillRect(0, jy - 30, W, 38);
      ctx.fillStyle = '#ff6b6b'; ctx.fillRect(0, jy - 3, W, 6);

      ns.forEach(function (n) {
        if (n.state === 1 || n.state === 2) return;
        var c = G.cols[n.semi]; if (!c) return;
        var yb = jy - (n.t - t) * pp;
        var h = Math.max(54, Math.min(n.d * pp, H * 0.7));
        var yt = yb - h;
        if (yt > H || yb < 0) return;
        var pal = PAL[degOf(n.semi).deg];
        var w = c.w * (c.black ? 0.95 : 0.8), x = c.cx - w / 2;
        ctx.globalAlpha = n.state === 3 ? 0.3 : 1;
        ctx.fillStyle = n.state === 3 ? '#9aa0b5' : pal.c;
        rr(x, yt, w, h, 16); ctx.fill();
        ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.stroke();
        // 標示
        var l = labelOf(n.semi), fs = Math.max(22, Math.min(54, c.w * 0.42));
        ctx.fillStyle = n.state === 3 ? '#fff' : pal.ink;
        ctx.font = '900 ' + fs + 'px system-ui, "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        var ty = yb - Math.min(h / 2, 36);
        ctx.fillText(l.text, c.cx, ty);
        if (l.oct) {
          ctx.font = '900 ' + Math.round(fs * 0.45) + 'px system-ui';
          ctx.fillText(dots(l.oct), c.cx, l.oct > 0 ? ty - fs * 0.62 : ty + fs * 0.62);
        }
        ctx.globalAlpha = 1;
      });
      // 命中時判定線上擴散的光環
      rings = rings.filter(function (r) { return r.life > 0 && r.x != null; });
      rings.forEach(function (r) {
        r.life -= dt; var k = 1 - r.life / 0.45;
        ctx.globalAlpha = Math.max(0, r.life / 0.45); ctx.strokeStyle = '#fff'; ctx.lineWidth = 6;
        ctx.beginPath(); ctx.ellipse(r.x, jy, 18 + k * 70, 8 + k * 22, 0, 0, 6.283); ctx.stroke();
      });
      ctx.globalAlpha = 1;
      // 粒子
      parts = parts.filter(function (p) { return p.life > 0; });
      parts.forEach(function (p) {
        p.life -= dt; p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        ctx.globalAlpha = Math.max(0, p.life / 0.7); ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }

    var run = {
      st: st,
      start: function () { hudReset(); last = performance.now(); },
      refresh: function () { /* 標示每幀重畫，不用特別處理 */ },
      update: function (ts) {
        var dt = Math.min(0.1, (ts - last) / 1000); last = ts;
        if (!ended) {
          var nt = t + dt;
          held = false;
          if (S.wait) {
            var nx = null; for (var i = 0; i < ns.length; i++) if (ns[i].state === 0) { nx = ns[i]; break; }
            if (nx && nt > nx.t) { nt = Math.max(t, nx.t); held = true; }
          } else {
            ns.forEach(function (n) {
              if (n.state === 0 && nt - n.t > WIN_GOOD) { n.state = 3; grade(st, 'miss'); feedback('retry'); hud(st); }
            });
            finishCheck();
          }
          t = nt;
          // 倒數
          var cd = Math.ceil(ns[0].t - t - 1e-6);
          var firstPending = ns[0].state === 0;
          $('countdown').textContent = (firstPending && cd >= 1 && cd <= 3) ? cd : (firstPending && cd === 0 ? '' : '');
          // 即將到線的鍵亮燈
          var m = {};
          ns.forEach(function (n) { if (n.state === 0 && n.t - t < 1.0 && n.t - t > -WIN_GOOD) m[n.semi] = true; });
          var same = Object.keys(m).join() === Object.keys(G.lit).join();
          if (!same) { setLights(m); G.lit = m; }
        }
        draw(dt);
      },
      press: function (semi, el) {
        if (ended) return;
        var tp = curT(), best = null;
        ns.forEach(function (n) {
          if (n.state !== 0 || n.semi !== semi) return;
          var d = Math.abs(tp - n.t);
          if (d <= WIN_GOOD && (!best || d < best.d)) best = { n: n, d: d };
        });
        if (best) {
          var n = best.n, g;
          if (S.wait && held) g = n.wrong > 0 ? 'good' : 'perfect';
          else g = best.d <= WIN_PERFECT ? 'perfect' : 'good';
          n.state = g === 'perfect' ? 1 : 2;
          grade(st, g); gradeFeedback(st, g); hud(st);
          flash(el, 'ok', 350); resultFx(el, true);
          rings.push({ x: (G.cols[semi] || {}).cx, life: 0.45 });
          burst(semi, PAL[degOf(semi).deg].c, g === 'perfect' ? 18 : 9);
          finishCheck();
        } else {
          var near = null;
          ns.forEach(function (n) { if (n.state === 0 && Math.abs(tp - n.t) <= 0.45) near = n; });
          if (near) { near.wrong++; feedback('retry'); flash(el, 'shake', 300); resultFx(el, false); }
        }
      },
      stop: function () { ended = true; setLights({}); G.lit = {}; $('countdown').textContent = ''; }
    };
    return run;
  }

  var perf = { last: 0, sum: 0, n: 0 };
  function loop(ts) {
    G.raf = requestAnimationFrame(loop);
    // 觀察畫面順不順：連續 90 格平均超過 26ms（不到約 38 張/秒）就自動把特效降一級
    if (G.run && perf.last) {
      var d = ts - perf.last;
      if (d < 200) { perf.sum += d; perf.n++; }
      if (perf.n >= 90) {
        var avg = perf.sum / perf.n; perf.sum = 0; perf.n = 0;
        if (avg > 26 && S.fx !== 'low') { setFx(S.fx === 'high' ? 'mid' : 'low'); feedback('combo', '畫面有點卡，已改成較精簡的特效'); }
      }
    } else { perf.sum = 0; perf.n = 0; }
    perf.last = ts;
    if (G.run && G.run.update) G.run.update(ts);
  }
  var FX_NAME = { low: '精簡', mid: '標準', high: '華麗' };
  function setFx(v) {
    S.fx = v; saveSettings();
    $('btnFx').textContent = '✨ 特效：' + FX_NAME[v];
    Array.prototype.forEach.call(document.querySelectorAll('#fxSeg button'), function (b) { b.classList.toggle('on', b.dataset.fx === v); });
  }

  /* ───────── 遊戲流程 ───────── */
  function playerLabel(p) { return p ? (p.guest ? '🎹 訪客（不上榜）' : NICKS[p.nick].split(' ')[0] + ' ' + p.seat + ' 號・' + NICKS[p.nick].split(' ')[1]) : '🎹 還沒選座號'; }

  function startSession() {
    var lv = S.level, p = parseLevel(lv);
    G.parsed = p;
    var segs = S.relay > 0 ? TmdLite.splitBars(p, S.relay) : [{ startBar: 1, endBar: p.bars, notes: p.notes }];
    SESSION = { level: lv, parsed: p, segs: segs, idx: 0, results: [], mode: S.mode };
    buildKeyboard(p.notes.map(function (n) { return n.semi; }));
    $('gTitle').textContent = '〈' + lv.title + '〉';
    showScreen('game');
    requestAnimationFrame(function () { positionBlackKeys(); computeCols(); });
    if (S.relay > 0) S.player = null;
    refreshLabels();
    showReady();
    if (!G.raf) G.raf = requestAnimationFrame(loop);
  }

  function showReady() {
    stopDemo();
    if (G.run) { G.run.stop(); G.run = null; }
    var seg = SESSION.segs[SESSION.idx], isRelay = SESSION.segs.length > 1;
    $('stage').className = 'stage ' + S.mode;
    $('ribbon').innerHTML = ''; $('followCount').textContent = ''; $('followPrompt').textContent = '準備好了就按「開始」';
    $('countdown').textContent = ''; setLights({}); hudReset();
    $('gSub').textContent = (S.mode === 'follow' ? '亮燈跟彈' : '落下音符') + '・速度 ' + Math.round(S.speed * 100) + '%' + (S.mode === 'fall' && S.wait ? '・等我模式' : '');
    $('readySeg').textContent = isRelay ? '接力 第 ' + (SESSION.idx + 1) + ' / ' + SESSION.segs.length + ' 段・第 ' + seg.startBar + '–' + seg.endBar + ' 小節' : '';
    $('readyTitle').textContent = isRelay ? '換這位同學上台囉！' : '準備好了嗎？';
    $('readyDesc').textContent = S.mode === 'follow'
      ? '鍵盤會亮燈，按亮燈的鍵就對了。按錯沒關係，再試一次就好。'
      : '音符會從上面落下來，掉到紅線時按下同顏色的鍵。慢一點也沒關係！';
    $('btnPlayer').textContent = playerLabel(S.player);
    $('ready').classList.add('show');
    SESSION.mode = S.mode;
    computeCols();
  }

  function beginRun() {
    stopDemo();
    var seg = SESSION.segs[SESSION.idx];
    $('ready').classList.remove('show');
    $('stage').className = 'stage ' + S.mode;
    computeCols();
    G.run = (S.mode === 'follow' ? FollowRun : FallRun)(seg.notes, finishRun);
    G.run.start();
    $('fb').className = 'fb';
  }

  function finishRun(st) {
    G.run = null; setLights({}); G.lit = {};
    $('countdown').textContent = '';
    var stars = starsFor(st), seg = SESSION.segs[SESSION.idx];
    var res = { st: st, stars: stars, player: S.player, segIdx: SESSION.idx, saved: false };
    SESSION.results.push(res);
    if (S.player && !S.player.guest) { addScore(res); res.saved = true; }
    showResult(res);
  }

  /* ───────── 結算 ───────── */
  function showResult(res) {
    var st = res.st, isRelay = SESSION.segs.length > 1, last = SESSION.idx >= SESSION.segs.length - 1;
    $('resStars').innerHTML = [1, 2, 3].map(function (i) { return '<span class="s' + (i <= res.stars ? ' on' : '') + '">★</span>'; }).join('');
    $('resTitle').textContent = res.stars === 3 ? '太棒了！' : res.stars === 2 ? '做得很好！' : '完成囉！';
    $('resMsg').textContent = res.stars === 3 ? '幾乎都彈對了，你好厲害！' : res.stars === 2 ? '很不錯喔，再來一次可以拿到 3 顆星！' : '每一次練習都會更熟，再來一次試試看！';
    var retryTxt = SESSION.mode === 'follow' ? st.retries : st.miss;
    $('resStats').innerHTML =
      '<div><b>' + st.perfect + '</b><span>很棒</span></div><div><b>' + st.good + '</b><span>不錯</span></div>' +
      '<div><b>' + retryTxt + '</b><span>再試一次</span></div><div><b>' + st.best + '</b><span>最高連擊</span></div>';
    var who = res.player ? (res.player.guest ? '訪客（不上榜）' : playerLabel(res.player) + (res.saved ? ' 已登上排行榜 🏆' : '')) : '還沒選座號，選了才能登上排行榜';
    var teamTxt = '';
    if (isRelay && last) {
      var total = SESSION.results.reduce(function (a, r) { return a + r.stars; }, 0);
      teamTxt = '<br>🎉 接力完成！全隊 ' + total + ' / ' + (SESSION.segs.length * 3) + ' 顆星';
      SESSION.results.forEach(function (r, i) { teamTxt += '<br>第 ' + (i + 1) + ' 段 ' + (r.player && !r.player.guest ? esc(playerLabel(r.player)) : '訪客') + ' ' + '★'.repeat(r.stars); });
    }
    $('resWho').innerHTML = (isRelay ? '第 ' + (SESSION.idx + 1) + ' 段・' : '') + esc(who) + teamTxt;

    var btns = $('resBtns'); btns.innerHTML = '';
    function add(label, cls, fn) { var b = document.createElement('button'); b.type = 'button'; b.className = 'btn big ' + cls; b.textContent = label; b.addEventListener('click', fn); btns.appendChild(b); }
    if (isRelay && !last) add('下一位同學上台 ▶', 'primary', function () { closeOv('result'); SESSION.idx++; S.player = null; showReady(); });
    if (!res.player || (res.player && !res.saved && !res.player.guest)) {
      add('🎹 選座號登榜', 'accent', function () { openPicker(function () { if (S.player && !S.player.guest) { res.player = S.player; addScore(res); res.saved = true; } showResult(res); }); });
    }
    if (!isRelay || last) add('🔁 再玩一次', isRelay ? 'ghost' : 'primary', function () { closeOv('result'); SESSION.idx = 0; SESSION.results = []; if (isRelay) S.player = null; showReady(); });
    if (!isRelay || last) add(SESSION.mode === 'follow' ? '🌧️ 換玩落下音符' : '💡 換玩亮燈跟彈', 'ghost', function () { S.mode = SESSION.mode === 'follow' ? 'fall' : 'follow'; saveSettings(); closeOv('result'); SESSION.idx = 0; SESSION.results = []; showReady(); });
    add('🏆 排行榜', 'ghost', function () { openBoard(SESSION.level.id, SESSION.mode); });
    add('🏠 回首頁', 'ghost', function () { closeOv('result'); quitToHome(); });
    openOv('result');
  }

  function quitToHome() {
    if (G.run) { G.run.stop(); G.run = null; }
    stopDemo(); closeOv('result');
    showScreen('home');
    renderLevels();
  }

  /* ───────── 示範 ───────── */
  function stopDemo() {
    G.demoTimers.forEach(clearTimeout); G.demoTimers = [];
    if (G.run == null) setLights({});
    $('btnDemo').textContent = '👂 先聽一遍';
    $('btnDemo').dataset.on = '';
  }
  function startDemo() {
    var seg = SESSION.segs[SESSION.idx], spq = 60 / (G.parsed.bpm * S.speed);
    $('btnDemo').textContent = '⏹ 停止';
    $('btnDemo').dataset.on = '1';
    seg.notes.forEach(function (n) {
      G.demoTimers.push(setTimeout(function () {
        KbAudio.play(midiOf(n.semi), n.d * spq, 0.8);
        var m = {}; m[n.semi] = true; setLights(m);
      }, n.t * spq * 1000));
    });
    var end = seg.notes[seg.notes.length - 1];
    G.demoTimers.push(setTimeout(stopDemo, (end.t + end.d) * spq * 1000 + 400));
  }

  /* ───────── 玩家（去識別化：只能選座號＋動物暱稱） ───────── */
  var tmpSeat = null, tmpNick = 0;
  function openPicker(then) {
    G.pendingThen = then || null;
    var sg = $('seatGrid'); sg.innerHTML = '';
    for (var i = 1; i <= 40; i++) (function (n) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.dataset.seat = n;
      b.addEventListener('click', function () { tmpSeat = n; syncPicker(); });
      sg.appendChild(b);
    })(i);
    var ng = $('nickGrid'); ng.innerHTML = '';
    NICKS.forEach(function (nk, i) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = nk; b.dataset.nick = i;
      b.addEventListener('click', function () { tmpNick = i; syncPicker(); });
      ng.appendChild(b);
    });
    tmpSeat = S.player && !S.player.guest ? S.player.seat : null;
    tmpNick = S.player && !S.player.guest ? S.player.nick : 0;
    syncPicker();
    openOv('picker');
  }
  function syncPicker() {
    Array.prototype.forEach.call($('seatGrid').children, function (b) { b.classList.toggle('on', +b.dataset.seat === tmpSeat); });
    Array.prototype.forEach.call($('nickGrid').children, function (b) { b.classList.toggle('on', +b.dataset.nick === tmpNick); });
    $('btnPickOk').disabled = tmpSeat == null;
  }
  function pickerDone(p) {
    S.player = p; closeOv('picker');
    var th = G.pendingThen; G.pendingThen = null;
    if ($('game').classList.contains('active') && $('ready').classList.contains('show')) $('btnPlayer').textContent = playerLabel(S.player);
    if (th) th();
  }
  $('btnPickOk').addEventListener('click', function () { if (tmpSeat != null) pickerDone({ seat: tmpSeat, nick: tmpNick }); });
  $('btnGuest').addEventListener('click', function () { pickerDone({ guest: true }); });

  /* ───────── 排行榜 ───────── */
  function addScore(res) {
    var st = res.st, board = load(KEY_BOARD, []);
    board.push({
      lv: SESSION.level.id, lt: SESSION.level.title, mode: SESSION.mode,
      seat: res.player.seat, nick: res.player.nick,
      acc: Math.round(100 * st.points / (3 * st.total)), stars: res.stars, combo: st.best,
      seg: SESSION.segs.length > 1 ? (res.segIdx + 1) + '/' + SESSION.segs.length : '',
      ts: Date.now()
    });
    if (board.length > 400) board = board.slice(-400);
    save(KEY_BOARD, board);
  }
  var boardLv = null, boardMode = 'follow';
  function openBoard(lvId, mode) {
    var levels = allLevels();
    boardLv = lvId || boardLv || levels[0].id;
    boardMode = mode || boardMode;
    renderBoard();
    openOv('board');
  }
  function renderBoard() {
    var levels = allLevels();
    var lc = $('boardLevels'); lc.innerHTML = '';
    levels.forEach(function (lv) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = lv.emoji + ' ' + lv.title; b.className = lv.id === boardLv ? 'on' : '';
      b.addEventListener('click', function () { boardLv = lv.id; renderBoard(); });
      lc.appendChild(b);
    });
    var mc = $('boardModes'); mc.innerHTML = '';
    [['follow', '💡 亮燈跟彈'], ['fall', '🌧️ 落下音符']].forEach(function (m) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = m[1]; b.className = m[0] === boardMode ? 'on' : '';
      b.addEventListener('click', function () { boardMode = m[0]; renderBoard(); });
      mc.appendChild(b);
    });
    var rows = load(KEY_BOARD, []).filter(function (r) { return r.lv === boardLv && r.mode === boardMode; });
    rows.sort(function (a, b) { return b.acc - a.acc || b.combo - a.combo || a.ts - b.ts; });
    rows = rows.slice(0, 10);
    var ol = $('boardList');
    if (!rows.length) { ol.innerHTML = '<li class="empty">還沒有人上榜，來當第一名吧！</li>'; return; }
    ol.innerHTML = rows.map(function (r, i) {
      var nk = NICKS[r.nick] || NICKS[0];
      return '<li><span class="rk">' + (i + 1) + '</span><span>' + esc(nk.split(' ')[0]) + ' ' + r.seat + ' 號・' + esc(nk.split(' ')[1]) + (r.seg ? '（接力 ' + r.seg + '）' : '') + '</span>' +
        '<span class="stars">' + '★'.repeat(r.stars) + '</span><span>' + r.acc + '%・連擊 ' + r.combo + '</span></li>';
    }).join('');
  }

  /* ───────── 老師區 ───────── */
  function openTeacher(lv) {
    if (lv && lv.placeholder) {
      $('tmdText').value = lv.templateTmd;
      $('tName').value = lv.title;
      $('tTarget').value = 'school-song';
      $('tReport').innerHTML = '這一關要放校歌旋律：請把簡譜貼進 <code>{ }</code> 之間，按「檢查樂譜」，再按「存成一關」。<br><span class="warn">旋律由老師提供，系統不會自己編。</span>';
    }
    renderCustomList();
    openOv('teacher');
  }
  function checkTmd() {
    var text = $('tmdText').value, rep = $('tReport');
    if (!text.trim()) { rep.innerHTML = '<span class="bad">文字框是空的。</span>'; return null; }
    var p = TmdLite.parse(text);
    var h = '';
    if (!p.notes.length) h += '<div class="bad">沒有讀到任何音符，這樣還不能當一關。</div>';
    else h += '<div class="okk">✔ 讀到了！</div>';
    h += '標題：' + esc(p.title || '（沒寫）') + '<br>速度：♩=' + Math.round(p.bpm) + '　主音 1 = ' + esc(p.tonicName) + '　拍號 ' + p.num + '/' + p.den +
      '<br>旋律軌：' + esc(p.instrument || '—') + '<br>共 ' + p.bars + ' 小節、' + p.notes.length + ' 個音';
    if (p.notes.length) {
      var lo = Math.min.apply(null, p.notes.map(function (n) { return n.semi; })), hi = Math.max.apply(null, p.notes.map(function (n) { return n.semi; }));
      h += '<br>音域：' + (hi - lo) + ' 個半音' + (p.notes.some(function (n) { return !isWhiteSemi(n.semi); }) ? '（有升降音，鍵盤會出現黑鍵）' : '');
    }
    if (p.warnings.length) h += '<hr>' + p.warnings.map(function (w) { return '<div class="warn">⚠ ' + esc(w) + '</div>'; }).join('');
    rep.innerHTML = h;
    if (!$('tName').value && p.title) $('tName').value = p.title;
    return p;
  }
  function isWhiteSemi(s) { return isWhite(s); }
  function saveTmd() {
    var p = checkTmd();
    if (!p || !p.notes.length) return;
    var list = load(KEY_CUSTOM, []);
    var target = $('tTarget').value, name = $('tName').value.trim() || p.title || '自訂關卡';
    var item = { id: target === 'new' ? 'c' + Date.now().toString(36) : target, title: name, tmd: $('tmdText').value };
    list = list.filter(function (x) { return x.id !== item.id; });
    list.push(item);
    save(KEY_CUSTOM, list);
    $('tReport').innerHTML += '<hr><div class="okk">💾 已存成關卡「' + esc(name) + '」，回首頁就看得到。</div>';
    renderCustomList(); renderLevels();
  }
  function renderCustomList() {
    var list = load(KEY_CUSTOM, []), box = $('tCustomList');
    var works = load(KEY_WORKS, []);
    if (!list.length && !works.length) { box.innerHTML = '<div class="none">還沒有自訂關卡，也還沒有同學作品。</div>'; return; }
    box.innerHTML = '';
    works.forEach(function (w) {
      var row = document.createElement('div'); row.className = 'row';
      row.innerHTML = '<span>🎼 ' + esc(w.title) + '（同學作品）</span>';
      var ed = document.createElement('button'); ed.className = 'btn small ghost'; ed.type = 'button'; ed.textContent = '看 TMD';
      ed.addEventListener('click', function () { $('tmdText').value = w.tmd; $('tName').value = ''; $('tTarget').value = 'new'; checkTmd(); });
      var del = document.createElement('button'); del.className = 'btn small ghost'; del.type = 'button'; del.textContent = '刪除';
      var armed = false;
      del.addEventListener('click', function () {
        if (!armed) { armed = true; del.textContent = '再按一次確認'; setTimeout(function () { armed = false; del.textContent = '刪除'; }, 3000); return; }
        save(KEY_WORKS, load(KEY_WORKS, []).filter(function (x) { return x.id !== w.id; }));
        renderCustomList(); renderLevels();
      });
      row.appendChild(ed); row.appendChild(del); box.appendChild(row);
    });
    list.forEach(function (c) {
      var row = document.createElement('div'); row.className = 'row';
      row.innerHTML = '<span>' + esc(c.title) + (c.id === 'school-song' ? '（校歌關卡）' : '') + '</span>';
      var ed = document.createElement('button'); ed.className = 'btn small ghost'; ed.type = 'button'; ed.textContent = '編輯';
      ed.addEventListener('click', function () { $('tmdText').value = c.tmd; $('tName').value = c.title; $('tTarget').value = c.id === 'school-song' ? 'school-song' : 'new'; checkTmd(); });
      var del = document.createElement('button'); del.className = 'btn small ghost'; del.type = 'button'; del.textContent = '刪除';
      var armed = false;
      del.addEventListener('click', function () {
        if (!armed) { armed = true; del.textContent = '再按一次確認'; setTimeout(function () { armed = false; del.textContent = '刪除'; }, 3000); return; }
        save(KEY_CUSTOM, load(KEY_CUSTOM, []).filter(function (x) { return x.id !== c.id; }));
        renderCustomList(); renderLevels();
      });
      row.appendChild(ed); row.appendChild(del); box.appendChild(row);
    });
  }

  /* ───────── 事件綁定 ───────── */
  Array.prototype.forEach.call(document.querySelectorAll('[data-close]'), function (b) {
    b.addEventListener('click', function () { var ov = b.closest('.overlay'); ov.hidden = true; if (ov.id === 'picker') G.pendingThen = null; });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-open]'), function (b) {
    b.addEventListener('click', function () { b.dataset.open === 'teacher' ? openTeacher() : openBoard(); });
  });
  $('btnBoard').addEventListener('click', function () { openBoard(); });
  $('btnTeacher').addEventListener('click', function () { openTeacher(); });
  $('btnSound').addEventListener('click', function () {
    S.sound = !S.sound; KbAudio.setEnabled(S.sound); saveSettings();
    $('btnSound').textContent = '🔊 聲音：' + (S.sound ? '開' : '關');
    if (S.sound) { KbAudio.ensure(); KbAudio.play(72, 0.5, 0.8); }
  });
  $('btnSound').textContent = '🔊 聲音：' + (S.sound ? '開' : '關');
  $('btnFx').addEventListener('click', function () { setFx(S.fx === 'low' ? 'mid' : S.fx === 'mid' ? 'high' : 'low'); });
  Array.prototype.forEach.call(document.querySelectorAll('#fxSeg button'), function (b) { b.addEventListener('click', function () { setFx(b.dataset.fx); }); });
  setFx(S.fx);

  Array.prototype.forEach.call(document.querySelectorAll('[data-mode]'), function (b) {
    b.addEventListener('click', function () { S.mode = b.dataset.mode; saveSettings(); syncPrep(); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-relay]'), function (b) {
    b.addEventListener('click', function () { S.relay = +b.dataset.relay; saveSettings(); syncPrep(); });
  });
  $('speed').addEventListener('input', function () { S.speed = (+this.value) / 100; saveSettings(); syncPrep(); });
  $('wait').addEventListener('change', function () { S.wait = this.checked; saveSettings(); });
  $('btnPrepGo').addEventListener('click', function () { KbAudio.ensure(); closeOv('prep'); startSession(); });

  Array.prototype.forEach.call(document.querySelectorAll('#labelSeg button'), function (b) {
    b.addEventListener('click', function () { S.label = b.dataset.label; saveSettings(); refreshLabels(); });
  });
  $('btnQuit').addEventListener('click', quitToHome);
  $('btnPlayer').addEventListener('click', function () { openPicker(); });
  $('btnDemo').addEventListener('click', function () { KbAudio.ensure(); $('btnDemo').dataset.on ? stopDemo() : startDemo(); });
  $('btnGo').addEventListener('click', function () {
    KbAudio.ensure();
    if (SESSION.segs.length > 1 && !S.player) { openPicker(beginRun); return; }
    beginRun();
  });

  $('tLoadTwinkle').addEventListener('click', function () { $('tmdText').value = KB_LEVELS[0].tmd; $('tName').value = ''; $('tTarget').value = 'new'; checkTmd(); });
  $('tLoadSchool').addEventListener('click', function () { var sc = allLevels().filter(function (l) { return l.id === 'school-song'; })[0]; $('tmdText').value = (sc && (sc.draft ? sc.tmd : sc.templateTmd)) || ''; $('tName').value = '石門國小校歌'; $('tTarget').value = 'school-song'; checkTmd();
    if (sc && sc.draft) $('tReport').insertAdjacentHTML('beforeend', '<br><span class="warn">這是由錄音自動分析的草稿（不是官方譜）：請對照原版錄音修正後再存成「取代校歌關卡」。原版錄音：<a href="https://web.smes.tyc.edu.tw/uploads/tadnews/file/shimen_song.mp3" target="_blank" rel="noopener noreferrer">學校網站的校歌 mp3</a></span>');
  });
  $('tClear').addEventListener('click', function () { $('tmdText').value = ''; $('tName').value = ''; $('tReport').textContent = '按「檢查樂譜」看看讀到了什麼。'; });
  $('tCheck').addEventListener('click', checkTmd);
  $('tSave').addEventListener('click', saveTmd);
  (function () {
    var b = $('tClearBoard'), armed = false;
    b.addEventListener('click', function () {
      if (!armed) { armed = true; b.textContent = '⚠ 再按一次確認清空'; setTimeout(function () { armed = false; b.textContent = '🗑️ 清空排行榜'; }, 3000); return; }
      save(KEY_BOARD, []); armed = false; b.textContent = '🗑️ 清空排行榜（已清空）';
    });
  })();

  // 整頁禁止縮放、禁止長按選單
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (ev) { document.addEventListener(ev, function (e) { e.preventDefault(); }); });
  document.addEventListener('dblclick', function (e) { e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', function (e) { if (!/^(TEXTAREA|INPUT)$/.test(e.target.tagName)) e.preventDefault(); });
  document.addEventListener('touchmove', function (e) { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  document.addEventListener('selectstart', function (e) { if (!/^(TEXTAREA|INPUT)$/.test(e.target.tagName)) e.preventDefault(); });
  document.addEventListener('pointerdown', function () { KbAudio.ensure(); }, { once: true, capture: true });
  window.addEventListener('resize', function () { if ($('game').classList.contains('active')) { positionBlackKeys(); computeCols(); } });
  window.addEventListener('orientationchange', function () { setTimeout(function () { positionBlackKeys(); computeCols(); }, 250); });

  renderLevels();
  window.KbApp = {
    $: $, esc: esc, load: load, save: save, S: S, G: G, KEY_WORKS: KEY_WORKS, NICKS: NICKS,
    showScreen: showScreen, openOv: openOv, closeOv: closeOv, openPicker: openPicker, playerLabel: playerLabel,
    labelInner: labelInner, colorVars: colorVars, openPrep: openPrep, renderLevels: renderLevels,
    saveSettings: saveSettings, allLevels: allLevels, pressFx: pressFx, resultFx: resultFx
  };
  window.__kb = { S: S, G: G, session: function () { return SESSION; } }; // 測試用
})();
