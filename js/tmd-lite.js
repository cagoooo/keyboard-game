/*
 * tmd-lite.js — 簡化版 TMD 文字樂譜解析器（鍵盤闖關原型用）
 *
 * 這不是 tmdlang 官方解析器，而是照 tmdlang 0.3.0 附的語法說明（MIT 授權）自己寫的小型版本，
 * 只負責「取出單軌旋律每個音的開始時間、長度、音高」。
 *
 * 支援：
 *   檔頭  ::SCORE::   ** 標題 **   != 速度   ?= 主音(C、G、A' …)   <4/4>
 *   段落  名稱:樂器@|偏移|{ <4*> 簡譜… }      （<N*> 切換基本拍；| 小節線可有可無）
 *   簡譜  1-7、0 休止、- 延長、' 升半音、, 降半音、^ 高八度、_ 低八度、(…)%(--) 連音群、
 *         1+3+5 和音（只取最高音）
 *   忽略  L1| 歌詞行、[C] 和弦標記（旋律軌內）、{!= 140} 等段內指令、區塊註解
 *   順序  -> A -> B -> A ->#   （沒寫就依段落出現順序）
 *   裸譜  整段文字只有 "1 1 5 5 6 6 5 -" 也能當一關
 *
 * 不支援（會在 warnings 提醒）：速度/調性中途變化、移調、巨集 (play/loop/canon…)、
 *   多旋律軌同時發聲、和弦軌與打擊軌（直接略過）。
 *
 * 時間單位：四分音符 = 1（quarter）。小節長度 = 拍號分子 × 4 / 拍號分母。
 */
(function (global) {
  'use strict';

  var MAJOR = [0, 2, 4, 5, 7, 9, 11];
  var NAME_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  var PC_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

  // 一個基本單位內的所有記號（用 sticky 逐個吃）
  var TOKEN_SRC =
    '\\s+|\\|+|<(\\d+)\\*>|\\[[^\\]]*\\]|\\)%\\(([-\\s]*)\\)|\\)|\\(' +
    '|([0-7][\'\\,]?[\\^_]*(?:\\+[0-7][\'\\,]?[\\^_]*)*)|-|[\\s\\S]';

  function stripComments(s) {
    return String(s || '').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\r/g, '');
  }

  function parseNoteToken(tok) {
    var parts = tok.split('+');
    var semis = [];
    for (var i = 0; i < parts.length; i++) {
      var m = /^([0-7])(['\,]?)([\^_]*)$/.exec(parts[i]);
      if (!m) return null;
      var d = +m[1];
      if (d === 0) continue;
      var s = MAJOR[d - 1];
      if (m[2] === "'") s += 1; else if (m[2] === ',') s -= 1;
      for (var k = 0; k < m[3].length; k++) s += m[3][k] === '^' ? 12 : -12;
      semis.push({ semi: s, deg: d });
    }
    return semis.length ? { rest: false, semis: semis } : { rest: true, semis: [] };
  }

  function weightOf(el) { return el.kind === 'group' ? el.span : el.w; }

  // 解析一個段落本體，回傳 { events:[{start,dur,rest,semis}], length, flags }
  function parseBody(body, chordMode) {
    var flags = { tempoChange: false, keyChange: false, unknown: {} };
    var text = body.split('\n').filter(function (l) { return !/^\s*L\d*\s*\|/.test(l); }).join('\n');
    text = text.replace(/\{([^}]*)\}/g, function (m, inner) {
      if (/^\s*!\s*[=+-]/.test(inner)) flags.tempoChange = true;
      if (/^\s*\?\s*[=+-]/.test(inner)) flags.keyChange = true;
      return ' ';
    });

    var unitQ = 1; // 預設 <4*>：一個單位 = 一個四分音符
    var root = { kind: 'group', children: [], span: 0, unitQ: 1 };
    var stack = [root];
    var re = new RegExp(TOKEN_SRC, 'y');
    var pos = 0;
    var n = text.length;

    function top() { return stack[stack.length - 1]; }
    function closeGroup(dashCount) {
      if (stack.length < 2) return;
      var g = stack.pop();
      var sum = 0;
      for (var i = 0; i < g.children.length; i++) sum += weightOf(g.children[i]);
      g.span = dashCount > 0 ? dashCount * g.unitQ : sum;
    }

    while (pos < n) {
      re.lastIndex = pos;
      var m = re.exec(text);
      if (!m) { pos++; continue; }
      pos = re.lastIndex;
      var tok = m[0];
      if (/^\s+$/.test(tok) || tok[0] === '|') continue;
      if (m[1] !== undefined) { unitQ = 4 / (+m[1]); continue; }
      if (tok[0] === '[') {
        if (chordMode) top().children.push({ kind: 'chord', w: unitQ, semis: [], rest: true });
        continue;
      }
      if (m[2] !== undefined) { closeGroup((m[2].match(/-/g) || []).length); continue; }
      if (tok === ')') { closeGroup(0); continue; }
      if (tok === '(') { stack.push({ kind: 'group', children: [], span: 0, unitQ: unitQ }); continue; }
      if (m[3] !== undefined) {
        var info = parseNoteToken(m[3]);
        if (!info) { flags.unknown[m[3]] = true; continue; }
        var el = { kind: info.rest ? 'rest' : 'note', rest: info.rest, semis: info.semis, w: unitQ };
        // 群組在開啟時還沒掛到父層，所以先檢查是否剛開的群組要掛上
        attachPendingGroups();
        top().children.push(el);
        continue;
      }
      if (tok === '-') {
        attachPendingGroups();
        var ch = top().children;
        var last = ch[ch.length - 1];
        if (last) { if (last.kind === 'group') last.span += unitQ; else last.w += unitQ; }
        continue;
      }
      flags.unknown[tok] = true;
    }
    // 沒關的括號自動關閉
    while (stack.length > 1) closeGroup(0);
    attachPendingGroups();

    // 把「開啟後尚未掛上父層」的群組掛上去
    function attachPendingGroups() {
      for (var i = 1; i < stack.length; i++) {
        var g = stack[i];
        if (g.attached) continue;
        stack[i - 1].children.push(g);
        g.attached = true;
      }
    }

    var events = [];
    var total = 0;
    for (var i = 0; i < root.children.length; i++) total += weightOf(root.children[i]);
    (function layout(children, start, tot) {
      var sum = 0, i;
      for (i = 0; i < children.length; i++) sum += weightOf(children[i]);
      if (sum <= 0) return;
      var scale = tot / sum, cur = start;
      for (i = 0; i < children.length; i++) {
        var c = children[i], dur = weightOf(c) * scale;
        if (c.kind === 'group') layout(c.children, cur, dur);
        else events.push({ start: cur, dur: dur, rest: c.rest, semis: c.semis, chord: c.kind === 'chord' });
        cur += dur;
      }
    })(root.children, 0, total);
    return { events: events, length: total, flags: flags };
  }

  function findEntries(src) {
    var entries = [], i = 0, n = src.length;
    while (i < n) {
      var ob = src.indexOf('{', i);
      if (ob < 0) break;
      var ls = src.lastIndexOf('\n', ob) + 1;
      var header = src.slice(ls, ob);
      var depth = 1, j = ob + 1;
      while (j < n && depth > 0) {
        var c = src[j];
        if (c === '{') depth++; else if (c === '}') depth--;
        j++;
      }
      var body = src.slice(ob + 1, depth === 0 ? j - 1 : j);
      var m = /^\s*([^\s:@{}\[\]]+)\s*:\s*([^\s@\[{}]+)\s*(?:\[[^\]]*\])?\s*@\s*\|?\s*([+-]?\d+)?\s*\|?\s*$/.exec(header);
      if (m) entries.push({ section: m[1], inst: m[2], offset: +(m[3] || 0), body: body });
      i = j;
    }
    return entries;
  }

  var CHORD_RE = /chord|和弦/i;
  var DRUM_RE = /drum|percussion|groove|鼓|打擊/i;
  var LEAD_RE = /vocal|melody|lead|旋律|主旋律|人聲|唱/i;

  function parse(text) {
    var warnings = [];
    var src = stripComments(text);
    var meta = { title: '', bpm: 100, tonicPc: 0, tonicName: 'C', num: 4, den: 4 };

    var mt = /^\s*\*\*\s*(.*?)\s*\*\*\s*$/m.exec(src);
    if (mt) meta.title = mt[1];
    var mb = /^\s*!=\s*([\d.]+)/m.exec(src);
    if (mb && +mb[1] > 0) meta.bpm = +mb[1];
    var mk = /^\s*\?=\s*([A-Ga-g])\s*([#b'’,♯♭]?)/m.exec(src);
    if (mk) {
      var pc = NAME_PC[mk[1].toUpperCase()];
      if (/[#'’♯]/.test(mk[2])) pc += 1; else if (/[b,♭]/.test(mk[2])) pc -= 1;
      meta.tonicPc = ((pc % 12) + 12) % 12;
      meta.tonicName = PC_NAMES[meta.tonicPc];
    }
    var ms = /^\s*<(\d+)\/(\d+)>\s*$/m.exec(src);
    if (ms && +ms[1] > 0 && +ms[2] > 0) { meta.num = +ms[1]; meta.den = +ms[2]; }
    var barQ = meta.num * 4 / meta.den;

    var entries = findEntries(src);
    if (!entries.length) {
      // 裸譜：把檔頭行拿掉，剩下的整段當一條旋律
      var bare = src.split('\n').filter(function (l) {
        return !/^\s*(::SCORE::|\*\*.*\*\*|!=.*|\?=.*|key=.*|<\d+\/\d+>|->.*|~.*|=~.*)\s*$/i.test(l);
      }).join('\n');
      entries = [{ section: 'main', inst: 'Melody', offset: 0, body: bare }];
    }

    // 播放順序
    var secOrder = [];
    entries.forEach(function (e) { if (secOrder.indexOf(e.section) < 0) secOrder.push(e.section); });
    var order = secOrder.slice();
    var mo = /^\s*->[\s\S]*?->\s*#/m.exec(src);
    if (mo) {
      var line = mo[0];
      if (/\(\s*(play|loop|canon|layer|seq|transpose|reverse|flip|major|minor|vary)\b/.test(line)) {
        warnings.push('播放順序裡有巨集（play/loop/canon…），簡化版不支援，已改用段落出現順序。');
      } else {
        if (/\{\s*\?/.test(line)) warnings.push('播放順序有移調 {?+n}，簡化版不移調，音高照原譜。');
        var names = line.replace(/\{[^}]*\}/g, ' ').split('->').map(function (s) {
          return s.replace(/\[[^\]]*\]/g, '').replace('#', '').trim();
        }).filter(Boolean);
        var known = names.filter(function (nm) { return secOrder.indexOf(nm) >= 0; });
        names.forEach(function (nm) { if (secOrder.indexOf(nm) < 0) warnings.push('播放順序提到「' + nm + '」，但找不到這個段落。'); });
        if (known.length) order = known;
      }
    }

    // 解析每個 entry（打擊軌略過）
    var parsed = [];
    entries.forEach(function (e) {
      if (DRUM_RE.test(e.inst)) return;
      var chordMode = CHORD_RE.test(e.inst);
      var r = parseBody(e.body, chordMode);
      parsed.push({ e: e, r: r, chordMode: chordMode });
      if (r.flags.tempoChange) warnings.push('「' + e.section + '」有中途變速 {!=…}，簡化版只用開頭速度。');
      if (r.flags.keyChange) warnings.push('「' + e.section + '」有中途轉調 {?=…}，簡化版不處理。');
      var unk = Object.keys(r.flags.unknown);
      if (unk.length && !chordMode) warnings.push('「' + e.section + ':' + e.inst + '」有看不懂的記號：' + unk.slice(0, 6).join(' ') + '（已略過）');
    });

    // 挑旋律樂器：非和弦非打擊，優先 Vocal/Melody/Lead，其次出現段落最多
    var score = {}, firstSeen = {}, idx = 0;
    parsed.forEach(function (p) {
      if (p.chordMode) return;
      var k = p.e.inst.toLowerCase();
      if (score[k] === undefined) { score[k] = LEAD_RE.test(p.e.inst) ? 100 : 0; firstSeen[k] = idx++; }
      score[k] += 1;
    });
    var best = null;
    Object.keys(score).forEach(function (k) {
      if (best === null || score[k] > score[best] || (score[k] === score[best] && firstSeen[k] < firstSeen[best])) best = k;
    });
    if (best === null) warnings.push('找不到旋律軌（只有和弦或打擊）。');
    var melodyInsts = {};
    parsed.forEach(function (p) { if (!p.chordMode && p.e.inst.toLowerCase() !== best) melodyInsts[p.e.inst] = true; });
    var otherMel = Object.keys(melodyInsts);
    if (otherMel.length) warnings.push('只取一條旋律軌「' + (best || '') + '」，略過：' + otherMel.join('、') + '。');

    // 排時間軸
    var notes = [], cursor = 0, dyad = false, offbar = {};
    order.forEach(function (sec) {
      var inSec = parsed.filter(function (p) { return p.e.section === sec; });
      var secLen = 0;
      inSec.forEach(function (p) {
        var off = p.e.offset < 0 ? 0 : p.e.offset;
        if (p.e.offset < 0) warnings.push('「' + sec + '」的 @|' + p.e.offset + '| 是弱起小節，簡化版當作從 0 開始。');
        var len = off * barQ + Math.ceil(p.r.length / barQ - 1e-6) * barQ;
        if (len > secLen) secLen = len;
        if (!p.chordMode && Math.abs(p.r.length / barQ - Math.round(p.r.length / barQ)) > 1e-6 && p.r.length > 0) {
          offbar[sec] = Math.round(p.r.length * 100) / 100;
        }
        if (p.chordMode || p.e.inst.toLowerCase() !== best) return;
        p.r.events.forEach(function (ev) {
          if (ev.rest || !ev.semis.length) return;
          if (ev.semis.length > 1) dyad = true;
          var top = ev.semis.reduce(function (a, b) { return b.semi > a.semi ? b : a; });
          notes.push({ t: cursor + off * barQ + ev.start, d: ev.dur, semi: top.semi, deg: top.deg });
        });
      });
      cursor += secLen;
    });
    Object.keys(offbar).forEach(function (sec) {
      warnings.push('「' + sec + '」旋律共 ' + offbar[sec] + ' 拍，不是整小節（每小節 ' + barQ + ' 拍），請檢查拍數。');
    });
    if (dyad) warnings.push('旋律裡有和音（1+3），簡化版只取最高音。');
    notes.sort(function (a, b) { return a.t - b.t; });
    if (!notes.length && best !== null) warnings.push('旋律軌裡沒有任何音符。');

    return {
      title: meta.title, bpm: meta.bpm, tonicPc: meta.tonicPc, tonicName: meta.tonicName,
      num: meta.num, den: meta.den, barQ: barQ,
      bars: Math.round(cursor / barQ), totalQ: cursor, notes: notes,
      instrument: best, order: order, warnings: warnings
    };
  }

  // 把整首切成 k 段（以小節為界），每段時間重新從 0 開始
  function splitBars(parsed, k) {
    var bars = Math.max(1, parsed.bars), barQ = parsed.barQ;
    k = Math.max(1, Math.min(k, bars));
    var segs = [];
    for (var i = 0; i < k; i++) {
      var b0 = Math.round(i * bars / k), b1 = Math.round((i + 1) * bars / k);
      var lo = b0 * barQ - 1e-6, hi = b1 * barQ - 1e-6;
      var list = parsed.notes.filter(function (n) { return n.t >= lo && n.t < hi; })
        .map(function (n) { return { t: n.t - b0 * barQ, d: n.d, semi: n.semi, deg: n.deg }; });
      if (list.length) segs.push({ startBar: b0 + 1, endBar: b1, notes: list });
    }
    return segs;
  }

  var api = { parse: parse, splitBars: splitBars, PC_NAMES: PC_NAMES, _parseBody: parseBody };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.TmdLite = api;
})(typeof window !== 'undefined' ? window : globalThis);
