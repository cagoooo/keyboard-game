/*
 * composer-core.js — 作曲小工坊的「純資料」部分（不碰畫面，方便用 node 測試）
 *
 * 學生編輯的是一排格子，每格 = 一拍（4/4，每小節 4 格）：
 *   null            空格（等於休息）
 *   {t:'n',deg,oct} 音符：deg 1-7，oct -1/0/1（低/中/高八度）
 *   {t:'r'}         休息 0
 *   {t:'h'}         拉長 -（把前一個音多撐一拍）
 * 輸出成標準 TMD 文字，所以學生作品和老師貼的樂譜走同一條路徑。
 */
(function (global) {
  'use strict';
  var MAJOR = [0, 2, 4, 5, 7, 9, 11];
  var BEATS = 4;
  var MAX_BARS = 8, MIN_BARS = 2;

  function makeCells(bars) { var a = []; for (var i = 0; i < bars * BEATS; i++) a.push(null); return a; }
  function resize(cells, bars) {
    var n = bars * BEATS, out = cells.slice(0, n);
    while (out.length < n) out.push(null);
    return out;
  }
  function lastFilled(cells) {
    for (var i = cells.length - 1; i >= 0; i--) if (cells[i]) return i;
    return -1;
  }
  function usedBars(cells) {
    var l = lastFilled(cells);
    return l < 0 ? 1 : Math.floor(l / BEATS) + 1;
  }
  function tokenOf(c, prev) {
    if (!c || c.t === 'r') return '0';
    if (c.t === 'h') return prev ? '-' : '0'; // 開頭的拉長沒有可延長的音，當休息
    var s = String(c.deg), i;
    if (c.oct > 0) for (i = 0; i < c.oct; i++) s += '^';
    if (c.oct < 0) for (i = 0; i < -c.oct; i++) s += '_';
    return s;
  }
  function cleanTitle(t) { return String(t || '我的作品').replace(/[*\r\n]/g, ' ').trim().slice(0, 24) || '我的作品'; }

  /** 轉成 TMD 文字（只輸出到最後一個有內容的小節） */
  function toTmd(cells, opt) {
    opt = opt || {};
    var bars = usedBars(cells), lines = [], prev = false;
    for (var b = 0; b < bars; b++) {
      var toks = [];
      for (var k = 0; k < BEATS; k++) {
        var c = cells[b * BEATS + k] || null;
        toks.push(tokenOf(c, prev));
        prev = true; // 前面有格子（音符或休息）就能被拉長
      }
      lines.push('    | ' + toks.join(' ') + ' |');
    }
    return ['::SCORE::', '** ' + cleanTitle(opt.title) + ' **', '!= ' + (opt.bpm || 90), '?= C', '<4/4>', '',
      'A:Melody@|0|{', '    <4*>'].concat(lines, ['}', '', '-> A ->#', '']).join('\n');
  }

  /** 轉成可播放的事件：[{cell, start(拍), dur(拍), semi}] */
  function toEvents(cells) {
    var ev = [], cur = null;
    cells.forEach(function (c, i) {
      if (c && c.t === 'n') {
        cur = { cell: i, start: i, dur: 1, semi: MAJOR[c.deg - 1] + 12 * (c.oct || 0) };
        ev.push(cur);
      } else if (c && c.t === 'h') {
        if (cur) cur.dur++;
      } else cur = null;
    });
    return ev;
  }
  function countNotes(cells) { return toEvents(cells).length; }

  var api = { makeCells: makeCells, resize: resize, usedBars: usedBars, toTmd: toTmd, toEvents: toEvents, countNotes: countNotes, MAJOR: MAJOR, BEATS: BEATS, MAX_BARS: MAX_BARS, MIN_BARS: MIN_BARS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.ComposerCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
