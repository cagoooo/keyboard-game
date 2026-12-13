// 用法：node tests/parser-test.js
const assert = require('assert');
const T = require('../js/tmd-lite.js');
const fs = require('fs');
const vm = require('vm');
let n = 0;
function ok(name, fn) { fn(); n++; console.log('✔', name); }

ok('小星星最簡 TMD', () => {
  const p = T.parse(`::SCORE::
** 小星星 **
!= 100
?= C
<4/4>
A:Melody@|0|{
  <4*>
  | 1 1 5 5 | 6 6 5 - |
  L| 一 閃 一 閃 | 亮 晶 晶 - |
}
-> A -> A ->#`);
  assert.equal(p.title, '小星星'); assert.equal(p.bpm, 100);
  assert.equal(p.notes.length, 14); assert.equal(p.bars, 4);
  assert.deepStrictEqual(p.notes.slice(0, 7).map(x => x.semi), [0, 0, 7, 7, 9, 9, 7]);
  assert.equal(p.notes[6].d, 2);        // 5 - = 兩拍
  assert.equal(p.notes[7].t, 8);        // 第二遍 A 從第 3 小節開始
  assert.equal(p.warnings.length, 0, p.warnings.join('|'));
});
ok('八度與升降', () => {
  const p = T.parse(`<4/4>\nA:Melody@|0|{ <4*> 1^ 5_ 1' 7, }\n-> A ->#`);
  assert.deepStrictEqual(p.notes.map(x => x.semi), [12, -5, 1, 10]);
});
ok('連音群與 <8*>', () => {
  const p = T.parse(`A:Melody@|0|{ <8*> (1 2 3)%(--) 4 5 6 }\n-> A ->#`);
  assert.equal(p.notes.length, 6);
  // 三連音佔 2 個八分單位 = 1 拍
  assert.ok(Math.abs(p.notes[0].d - 1 / 3) < 1e-9);
  assert.ok(Math.abs(p.notes[3].t - 1) < 1e-9);
});
ok('休止與延音', () => {
  const p = T.parse(`A:Melody@|0|{ <4*> 1 0 3 - }\n-> A ->#`);
  assert.deepStrictEqual(p.notes.map(x => [x.t, x.d]), [[0, 1], [2, 2]]);
});
ok('裸譜', () => {
  const p = T.parse('1 1 5 5 6 6 5 -');
  assert.equal(p.notes.length, 7); assert.equal(p.bars, 2);
});
ok('和弦軌/打擊軌被略過，拍數檢查', () => {
  const p = T.parse(`<4/4>
A:CHORD@|0|{ <1*> [C] [G] }
A:Drums@|0|{ <4*> B S B S }
A:Vocal@|0|{ <4*> 1 2 3 4 5 }
-> A ->#`);
  assert.equal(p.instrument, 'vocal');
  assert.equal(p.notes.length, 5);
  assert.ok(p.warnings.some(w => w.includes('不是整小節')));
});
ok('和音只取最高音、中途變速有警告', () => {
  const p = T.parse(`A:Melody@|0|{ <4*> 1+3+5 {!= 140} 2 }\n-> A ->#`);
  assert.equal(p.notes[0].semi, 7);
  assert.ok(p.warnings.some(w => w.includes('和音')) && p.warnings.some(w => w.includes('變速')));
});
ok('主音 ?= G 解析', () => {
  const p = T.parse(`?= G\nA:Melody@|0|{ <4*> 1 }`);
  assert.equal(p.tonicPc, 7);
});
ok('切接力段', () => {
  const p = T.parse(`A:Melody@|0|{ <4*> 1 2 3 4 | 5 6 7 1^ | 1 1 1 1 | 2 2 2 2 }`);
  const s = T.splitBars(p, 2);
  assert.equal(s.length, 2); assert.equal(s[0].notes.length, 8); assert.equal(s[1].notes[0].t, 0);
  assert.equal(s[1].startBar, 3);
});
// 內建關卡
const ctx = { window: {} }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../js/levels.js', 'utf8'), ctx);
ok('內建〈小星星〉= 42 個音、12 小節', () => {
  const tw = ctx.window.KB_LEVELS.find(l => l.id === 'twinkle');
  const p = T.parse(tw.tmd);
  assert.equal(p.notes.length, 42); assert.equal(p.bars, 12);
  assert.equal(p.warnings.length, 0, p.warnings.join('|'));
});
ok('校歌佔位 = 沒有音符（不得編造旋律）', () => {
  const sc = ctx.window.KB_LEVELS.find(l => l.id === 'school-song');
  assert.equal(T.parse(sc.templateTmd).notes.length, 0);
});

// ── 作曲小工坊核心 ──
const C = require('../js/composer-core.js');
const N = (deg, oct = 0) => ({ t: 'n', deg, oct }), H = { t: 'h' }, R = { t: 'r' };
ok('作曲：格子 → TMD → 解析器 往返一致', () => {
  let cells = C.makeCells(4);
  [N(1), N(1), N(5), N(5), N(6), N(6), N(5), H, N(1, 1), N(7, -1), R, N(3), N(2), H, H, H].forEach((c, i) => cells[i] = c);
  const tmd = C.toTmd(cells, { title: '測試曲', bpm: 80 });
  const p = T.parse(tmd);
  const ev = C.toEvents(cells);
  assert.equal(p.warnings.length, 0, p.warnings.join('|'));
  assert.equal(p.bars, 4); assert.equal(p.bpm, 80); assert.equal(p.title, '測試曲');
  assert.deepStrictEqual(p.notes.map(n => [n.t, n.d, n.semi]), ev.map(e => [e.start, e.dur, e.semi]));
  assert.equal(p.notes[6].d, 2);          // 5 -
  assert.equal(p.notes[7].semi, 12);      // 高八度 Do
  assert.equal(p.notes[8].semi, 11 - 12); // 低八度 Si
  assert.equal(p.notes[10].d, 4);         // 2 - - -
});
ok('作曲：只用到的小節才輸出；開頭拉長當休息；空格當休息', () => {
  let cells = C.makeCells(8); cells[0] = H; cells[2] = N(3);
  const p = T.parse(C.toTmd(cells));
  assert.equal(p.bars, 1); assert.equal(p.notes.length, 1); assert.equal(p.notes[0].t, 2);
  assert.equal(C.usedBars(C.makeCells(4)), 1);
});
ok('作曲：標題裡的星號與換行會被清掉', () => {
  assert.ok(!/\*\*.*\*.*\*\*/.test(C.toTmd([N(1)], { title: 'a*b\nc' }).split('\n')[1].slice(2, -2)));
});
console.log('\n全部 ' + n + ' 項通過');
