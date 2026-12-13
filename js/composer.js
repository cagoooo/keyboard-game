/* composer.js — 作曲小工坊：學生專用的簡單編輯畫面（只有數字、休息、拉長、高低音） */
(function () {
  'use strict';
  var A = window.KbApp, C = ComposerCore, $ = A.$, S = A.S;
  var KEY_DRAFT = 'kbgame.draft.v1';

  var st = { cells: C.makeCells(4), bars: 4, bpm: 90, oct: 0, cursor: 0 };
  var timers = [], playing = false, toastTimer = 0;

  // 還原草稿（重新整理或不小心關掉也不會丟）
  (function restore() {
    var d = A.load(KEY_DRAFT, null);
    if (d && Array.isArray(d.cells) && d.bars >= C.MIN_BARS && d.bars <= C.MAX_BARS) {
      st.bars = d.bars; st.bpm = d.bpm || 90; st.cells = C.resize(d.cells, d.bars); st.cursor = Math.min(d.cursor || 0, st.cells.length - 1);
    }
  })();
  function saveDraft() { A.save(KEY_DRAFT, { cells: st.cells, bars: st.bars, bpm: st.bpm, cursor: st.cursor }); }

  function semiOf(deg, oct) { return C.MAJOR[deg - 1] + 12 * oct; }
  function midi(deg, oct) { return 60 + semiOf(deg, oct); }

  function toast(msg) {
    var t = $('cToast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  /* ───── 畫面 ───── */
  function render() {
    var box = $('cScore'), html = '', lastNote = null;
    for (var b = 0; b < st.bars; b++) {
      html += '<div class="c-bar"><span class="c-bno">第 ' + (b + 1) + ' 小節</span><div class="c-cells">';
      for (var k = 0; k < C.BEATS; k++) {
        var i = b * C.BEATS + k, c = st.cells[i], cls = 'cell', inner = '', style = '';
        if (c && c.t === 'n') {
          lastNote = c; cls += ' note'; style = A.colorVars(semiOf(c.deg, c.oct)); inner = A.labelInner(semiOf(c.deg, c.oct));
        } else if (c && c.t === 'h') {
          cls += ' hold'; inner = '━';
          if (lastNote) style = A.colorVars(semiOf(lastNote.deg, lastNote.oct));
        } else if (c && c.t === 'r') { cls += ' rest'; inner = '0'; lastNote = null; }
        else { inner = '<i class="dot">·</i>'; lastNote = null; }
        if (c && c.t === 'r') lastNote = null;
        if (i === st.cursor) cls += ' cur';
        html += '<button type="button" class="' + cls + '" data-i="' + i + '" style="' + style + '" aria-label="第 ' + (i + 1) + ' 拍">' + inner + '</button>';
      }
      html += '</div></div>';
    }
    box.innerHTML = html;
    $('cTmd').textContent = C.countNotes(st.cells) ? C.toTmd(st.cells, { title: '我的作品', bpm: st.bpm }) : '（先排幾個音，這裡就會出現電腦讀的文字樂譜）';
    Array.prototype.forEach.call(document.querySelectorAll('#cBars button'), function (b) { b.classList.toggle('on', +b.dataset.bars === st.bars); });
    Array.prototype.forEach.call(document.querySelectorAll('#cTempo button'), function (b) { b.classList.toggle('on', +b.dataset.bpm === st.bpm); });
    Array.prototype.forEach.call(document.querySelectorAll('#cOct button'), function (b) { b.classList.toggle('on', +b.dataset.oct === st.oct); });
    Array.prototype.forEach.call(document.querySelectorAll('#cLabel button'), function (b) { b.classList.toggle('on', b.dataset.label === S.label); });
    renderKeys();
    var cur = box.querySelector('.cell.cur');
    if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    saveDraft();
  }
  function renderKeys() {
    var html = '';
    for (var d = 1; d <= 7; d++) {
      var sm = semiOf(d, st.oct);
      html += '<button type="button" class="ckey" data-deg="' + d + '" style="' + A.colorVars(sm) + '"><span class="lbl">' + A.labelInner(sm) + '</span></button>';
    }
    $('cKeys').innerHTML = html;
  }

  /* ───── 編輯動作 ───── */
  function advance() {
    if (st.cursor < st.cells.length - 1) { st.cursor++; return; }
    if (st.bars < C.MAX_BARS) { st.bars++; st.cells = C.resize(st.cells, st.bars); st.cursor++; toast('自動多加了一小節'); }
    else toast('已經排到最後一格囉（最多 ' + C.MAX_BARS + ' 小節）');
  }
  function put(cell) {
    var idx = st.cursor;
    st.cells[idx] = cell; advance(); render();
    var el = document.querySelector('#cScore .cell[data-i="' + idx + '"]');
    if (el) { el.classList.add('pop'); setTimeout(function () { el.classList.remove('pop'); }, 350); }
  }
  function putNote(deg) { stopPlay(); KbAudio.ensure(); KbAudio.play(midi(deg, st.oct), 0.7, 0.85); put({ t: 'n', deg: deg, oct: st.oct }); }
  function putRest() { stopPlay(); put({ t: 'r' }); }
  function putHold() {
    stopPlay();
    if (st.cursor === 0) { toast('「拉長」要接在前面的音後面喔'); return; }
    put({ t: 'h' });
  }
  function del() {
    stopPlay();
    if (!st.cells[st.cursor] && st.cursor > 0) st.cursor--;
    st.cells[st.cursor] = null; render();
  }
  function setBars(n) {
    if (n === st.bars) return;
    if (n < st.bars && C.usedBars(st.cells) > n) { toast('後面的小節還有音，先刪掉再縮短'); return; }
    st.bars = n; st.cells = C.resize(st.cells, n); st.cursor = Math.min(st.cursor, st.cells.length - 1); render();
  }

  /* ───── 聽聽看 ───── */
  function stopPlay() {
    timers.forEach(clearTimeout); timers = []; playing = false;
    $('cPlay').textContent = '▶ 聽聽看';
    Array.prototype.forEach.call(document.querySelectorAll('#cScore .cell.playing'), function (e) { e.classList.remove('playing'); });
  }
  function play() {
    if (playing) { stopPlay(); return; }
    var ev = C.toEvents(st.cells);
    if (!ev.length) { toast('先排幾個音，再來聽聽看'); return; }
    KbAudio.ensure(); playing = true; $('cPlay').textContent = '⏹ 停止';
    var spb = 60 / st.bpm;
    ev.forEach(function (e) {
      timers.push(setTimeout(function () {
        KbAudio.play(60 + e.semi, e.dur * spb, 0.85);
        Array.prototype.forEach.call(document.querySelectorAll('#cScore .cell.playing'), function (x) { x.classList.remove('playing'); });
        var el = document.querySelector('#cScore .cell[data-i="' + e.cell + '"]'); if (el) el.classList.add('playing');
      }, e.start * spb * 1000));
    });
    var last = ev[ev.length - 1];
    timers.push(setTimeout(stopPlay, (last.start + last.dur) * spb * 1000 + 300));
  }

  /* ───── 存成關卡 ───── */
  function uniqueTitle(base) {
    var works = A.load(A.KEY_WORKS, []), names = works.map(function (w) { return w.title; });
    if (names.indexOf(base) < 0) return base;
    var n = 2; while (names.indexOf(base + '（' + n + '）') >= 0) n++;
    return base + '（' + n + '）';
  }
  var lastLevel = null;
  function doSave() {
    var p = S.player, who, base;
    if (p && !p.guest) { var nk = A.NICKS[p.nick].split(' ')[0]; base = nk + ' ' + p.seat + ' 號的作品'; who = A.playerLabel(p); }
    else { base = '訪客的作品'; who = '訪客'; }
    var title = uniqueTitle(base);
    var tmd = C.toTmd(st.cells, { title: title, bpm: st.bpm });
    var works = A.load(A.KEY_WORKS, []);
    var id = 'w' + Date.now().toString(36);
    works.push({ id: id, title: title, tmd: tmd, who: who });
    if (works.length > 60) works = works.slice(-60);
    A.save(A.KEY_WORKS, works);
    A.renderLevels();
    lastLevel = A.allLevels().filter(function (l) { return l.id === id; })[0];
    $('cDoneInfo').textContent = '〈' + title + '〉已經變成一關，在首頁「同學作品」找得到。';
    A.openOv('cDone');
  }
  function save() {
    stopPlay();
    if (C.countNotes(st.cells) < 3) { toast('至少要排 3 個音才能存成關卡'); return; }
    if (!S.player) A.openPicker(doSave); else doSave();
  }
  function challenge(mode) {
    A.closeOv('cDone'); stopPlay();
    S.mode = mode; A.saveSettings(); S.relay = 0;
    A.showScreen('home'); A.renderLevels();
    if (lastLevel) A.openPrep(lastLevel);
  }

  /* ───── 事件 ───── */
  $('cScore').addEventListener('click', function (e) {
    var c = e.target.closest ? e.target.closest('.cell') : null;
    if (!c) return;
    stopPlay(); st.cursor = +c.dataset.i; render();
  });
  $('cKeys').addEventListener('pointerdown', function (e) {
    var k = e.target.closest ? e.target.closest('.ckey') : null;
    if (!k) return;
    e.preventDefault(); k.classList.add('down'); A.pressFx(k, e); putNote(+k.dataset.deg);
  });
  function up(e) { Array.prototype.forEach.call(document.querySelectorAll('.ckey.down'), function (k) { k.classList.remove('down'); }); }
  window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);

  $('cRest').addEventListener('click', putRest);
  $('cHold').addEventListener('click', putHold);
  $('cDel').addEventListener('click', del);
  (function () {
    var b = $('cClear'), armed = false;
    b.addEventListener('click', function () {
      stopPlay();
      if (!armed) { armed = true; b.textContent = '⚠ 再按一次確定'; setTimeout(function () { armed = false; b.textContent = '🗑️ 全部重來'; }, 3000); return; }
      armed = false; b.textContent = '🗑️ 全部重來'; st.cells = C.makeCells(st.bars); st.cursor = 0; render();
    });
  })();
  Array.prototype.forEach.call(document.querySelectorAll('#cBars button'), function (b) { b.addEventListener('click', function () { setBars(+b.dataset.bars); }); });
  Array.prototype.forEach.call(document.querySelectorAll('#cTempo button'), function (b) { b.addEventListener('click', function () { st.bpm = +b.dataset.bpm; render(); }); });
  Array.prototype.forEach.call(document.querySelectorAll('#cOct button'), function (b) { b.addEventListener('click', function () { st.oct = +b.dataset.oct; render(); }); });
  Array.prototype.forEach.call(document.querySelectorAll('#cLabel button'), function (b) { b.addEventListener('click', function () { S.label = b.dataset.label; A.saveSettings(); render(); }); });
  $('cPlay').addEventListener('click', play);
  $('cSave').addEventListener('click', save);
  $('cBack').addEventListener('click', function () { stopPlay(); A.showScreen('home'); });
  $('cChallengeFollow').addEventListener('click', function () { challenge('follow'); });
  $('cChallengeFall').addEventListener('click', function () { challenge('fall'); });
  $('cKeepEditing').addEventListener('click', function () { A.closeOv('cDone'); });
  $('cGoHome').addEventListener('click', function () { A.closeOv('cDone'); A.showScreen('home'); });

  window.KbComposer = {
    open: function () { A.G.parsed = null; if (S.label === 'note') { S.label = 'num'; } A.showScreen('composer'); render(); },
    _state: st
  };
})();
