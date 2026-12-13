/* audio.js — Web Audio 合成「鋼琴風格」音色（不載任何音色檔）
 * 2026-12 針對 iPad 調整：
 *  - 解鎖：iOS 要在 touchend/click 裡 resume，並播一個靜音緩衝；狀態被系統中斷（interrupted）時下次按鍵自動恢復
 *  - 靜音開關：Safari 16.4+ 設 navigator.audioSession.type='playback'，讓側邊靜音開關不再吃掉聲音
 *  - 變輕：每個音只用 3 個振盪器＋1 個濾波器（原本 7 個），多指同時按不會爆音或卡頓
 *  - 變大聲：整體增益提高，iPad 喇叭比較小聲
 */
window.KbAudio = (function () {
  'use strict';
  var ctx = null, master = null, noiseBuf = null;
  var enabled = true, voices = 0, unlocked = false;

  function setupSession() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* 舊版 Safari 沒有，略過 */ }
  }

  function ensure() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      setupSession();
      try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { ctx = new AC(); }
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12; comp.ratio.value = 3; comp.attack.value = 0.003; comp.release.value = 0.15;
      master = ctx.createGain();
      master.gain.value = 1.5;
      master.connect(comp); comp.connect(ctx.destination);
      var len = Math.floor(ctx.sampleRate * 0.04);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      ctx.onstatechange = function () { if (ctx.state !== 'running') unlocked = false; };
    }
    if (ctx.state !== 'running') { try { ctx.resume(); } catch (e) { /* ignore */ } }
    return ctx;
  }

  // iOS：用「靜音緩衝」把音訊打通（必須在使用者手勢事件裡呼叫）
  function unlock() {
    var c = ensure();
    if (!c) return;
    try {
      var b = c.createBuffer(1, 1, 22050), s = c.createBufferSource();
      s.buffer = b; s.connect(c.destination); s.start(0);
    } catch (e) { /* ignore */ }
    if (c.state === 'running') unlocked = true;
  }
  ['touchend', 'pointerup', 'click', 'keydown'].forEach(function (ev) {
    window.addEventListener(ev, function () { if (!unlocked) unlock(); }, { capture: true, passive: true });
  });

  /** midi: 音高；hold: 按住的秒數（只影響尾巴）；vel 0~1 */
  function play(midi, hold, vel) {
    if (!enabled) return;
    var c = ensure();
    if (!c || voices > 14) return;
    vel = vel == null ? 0.8 : vel;
    hold = hold == null ? 0.7 : hold;
    var t = c.currentTime + 0.003;
    var f = 440 * Math.pow(2, (midi - 69) / 12);
    var ring = Math.max(0.45, Math.min(2.0, 1.9 - (midi - 48) * 0.02)) + hold * 0.2;

    var out = c.createGain();
    var lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(8000, f * 8), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(900, f * 2.2), t + ring * 0.5);
    out.connect(lp); lp.connect(master);
    out.gain.setValueAtTime(0.0001, t);
    out.gain.linearRampToValueAtTime(0.5 * vel, t + 0.005);
    out.gain.exponentialRampToValueAtTime(0.19 * vel, t + 0.2);
    out.gain.exponentialRampToValueAtTime(0.0003, t + ring);
    var end = t + ring + 0.05;

    // 3 個泛音：基音、八度、十二度（足夠有鋼琴的「亮度」）
    [[1, 1.0, 1.0, 'sine'], [2, 0.45, 0.7, 'sine'], [3, 0.22, 0.5, 'triangle']].forEach(function (p) {
      var o = c.createOscillator();
      o.type = p[3]; o.frequency.value = f * p[0] * (p[0] === 1 ? 1 : 1.0006);
      var g = c.createGain();
      g.gain.setValueAtTime(p[1], t);
      g.gain.exponentialRampToValueAtTime(0.001, t + ring * p[2]);
      o.connect(g); g.connect(out);
      o.start(t); o.stop(end);
      if (p[0] === 1) { voices++; o.onended = function () { voices--; }; }
    });

    // 琴槌敲擊（短雜訊）
    var ns = c.createBufferSource();
    ns.buffer = noiseBuf;
    var ng = c.createGain();
    ng.gain.value = 0.1 * vel;
    ns.connect(ng); ng.connect(master);
    ns.start(t);
  }

  return {
    ensure: ensure,
    unlock: unlock,
    play: play,
    setEnabled: function (v) { enabled = !!v; },
    isEnabled: function () { return enabled; },
    state: function () { return ctx ? ctx.state : 'none'; },
    now: function () { return ctx ? ctx.currentTime : 0; }
  };
})();
