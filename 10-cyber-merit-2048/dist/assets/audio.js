(function (global) {
  'use strict';

  var ctx = null;
  var comp = null;
  var noiseBuf = null;
  var muted = false;
  var hapticEnabled = true;
  var lastVibrateAt = 0;
  var activeVoices = 0;

  var SKIN_PROFILES = {
    rosewood: { wave: 'sine', f0: 380, f1: 335, drop: 0.022, r2: 2.30, g2: 0.26, r3: 3.70, g3: 0.11, hitF: 1800, hitQ: 2.8, d1: 0.145, d2: 0.068, lpf: 3600 },
    cyber: { wave: 'triangle', f0: 420, f1: 210, drop: 0.036, r2: 2.00, g2: 0.22, r3: 3.50, g3: 0.16, hitF: 3400, hitQ: 4.2, d1: 0.120, d2: 0.085, lpf: 6200 },
    lucky_cat: { wave: 'sine', f0: 880, f1: 840, drop: 0.016, r2: 2.32, g2: 0.34, r3: 3.74, g3: 0.24, hitF: 4600, hitQ: 5.0, d1: 0.210, d2: 0.135, lpf: 8500 },
    jade: { wave: 'sine', f0: 528, f1: 518, drop: 0.018, r2: 2.76, g2: 0.28, r3: 4.12, g3: 0.14, hitF: 2900, hitQ: 4.6, d1: 0.320, d2: 0.190, lpf: 7200 },
    golden_lotus: { wave: 'sine', f0: 432, f1: 418, drop: 0.024, r2: 2.50, g2: 0.30, r3: 3.92, g3: 0.15, hitF: 2400, hitQ: 3.8, d1: 0.280, d2: 0.150, lpf: 6400 },
    star_nebula: { wave: 'triangle', f0: 660, f1: 640, drop: 0.020, r2: 2.00, g2: 0.28, r3: 3.00, g3: 0.18, hitF: 3800, hitQ: 4.5, d1: 0.260, d2: 0.160, lpf: 7800 }
  };

  var PENTATONIC = [523, 587, 659, 784, 880, 1046, 1175, 1319, 1568, 1760, 2093];

  function ensureContext() {
    if (ctx) {
      if (ctx.state === 'suspended') {
        try { ctx.resume(); } catch (e) {}
      }
      return ctx;
    }
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      comp.connect(ctx.destination);

      // 预生成 40ms 白噪 Buffer
      var len = Math.floor(ctx.sampleRate * 0.04);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    } catch (err) {
      ctx = null;
    }
    return ctx;
  }

  function unlock() {
    ensureContext();
  }

  function suspend() {
    if (ctx && ctx.state === 'running') {
      try { ctx.suspend(); } catch (e) {}
    }
  }

  function setMuted(m) {
    muted = !!m;
  }

  function setHaptic(h) {
    hapticEnabled = !!h;
  }

  function playMuyu(skinId, isCrit) {
    if (muted) return;
    var ac = ensureContext();
    if (!ac || activeVoices >= 8) return;

    var p = SKIN_PROFILES[skinId] || SKIN_PROFILES.rosewood;
    var now = ac.currentTime;
    var jitter = 1 + (Math.random() * 0.036 - 0.018);
    var f0 = p.f0 * jitter;
    var f1 = p.f1 * jitter;

    var lpf = ac.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(p.lpf, now);
    lpf.connect(comp);

    // 主腔体共振
    var osc1 = ac.createOscillator();
    var g1 = ac.createGain();
    osc1.type = p.wave;
    osc1.frequency.setValueAtTime(f0, now);
    osc1.frequency.exponentialRampToValueAtTime(f1, now + p.drop);
    g1.gain.setValueAtTime(0.001, now);
    g1.gain.linearRampToValueAtTime(isCrit ? 0.50 : 0.40, now + 0.002);
    g1.gain.exponentialRampToValueAtTime(0.001, now + p.d1);
    osc1.connect(g1);
    g1.connect(lpf);

    // 第一泛音
    var osc2 = ac.createOscillator();
    var g2 = ac.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(f0 * p.r2, now);
    osc2.frequency.exponentialRampToValueAtTime(f1 * p.r2, now + p.drop);
    g2.gain.setValueAtTime(0.001, now);
    g2.gain.linearRampToValueAtTime(p.g2 * 0.42, now + 0.002);
    g2.gain.exponentialRampToValueAtTime(0.001, now + p.d2);
    osc2.connect(g2);
    g2.connect(lpf);

    // 木槌瞬态冲击
    if (noiseBuf) {
      var nSrc = ac.createBufferSource();
      nSrc.buffer = noiseBuf;
      var bpf = ac.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.frequency.setValueAtTime(p.hitF, now);
      bpf.Q.value = p.hitQ;
      var ng = ac.createGain();
      ng.gain.setValueAtTime(0.22, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.015);
      nSrc.connect(bpf);
      bpf.connect(ng);
      ng.connect(lpf);
      nSrc.start(now);
      nSrc.stop(now + 0.02);
    }

    // 心流暴击叠高五度和声
    if (isCrit) {
      var oscC = ac.createOscillator();
      var gC = ac.createGain();
      oscC.type = 'sine';
      oscC.frequency.setValueAtTime(f1 * 1.5, now);
      gC.gain.setValueAtTime(0.001, now);
      gC.gain.linearRampToValueAtTime(0.22, now + 0.008);
      gC.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      oscC.connect(gC);
      gC.connect(lpf);
      oscC.start(now);
      oscC.stop(now + 0.24);
    }

    activeVoices += 1;
    osc1.onended = function () { activeVoices = Math.max(0, activeVoices - 1); };
    osc1.start(now);
    osc1.stop(now + p.d1 + 0.03);
    osc2.start(now);
    osc2.stop(now + p.d2 + 0.03);
  }

  function playSlide() {
    if (muted) return;
    var ac = ensureContext();
    if (!ac || !noiseBuf) return;
    var now = ac.currentTime;
    var src = ac.createBufferSource();
    src.buffer = noiseBuf;
    var bpf = ac.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.value = 1100;
    bpf.Q.value = 1.4;
    var g = ac.createGain();
    g.gain.setValueAtTime(0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    src.connect(bpf);
    bpf.connect(g);
    g.connect(comp);
    src.start(now);
    src.stop(now + 0.035);
  }

  function playMerge(lv) {
    if (muted) return;
    var ac = ensureContext();
    if (!ac) return;
    var now = ac.currentTime;
    var idx = Math.max(0, Math.min(PENTATONIC.length - 1, (lv || 2) - 2));
    var freq = PENTATONIC[idx];

    var osc = ac.createOscillator();
    var g = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(g);
    g.connect(comp);
    osc.start(now);
    osc.stop(now + 0.21);

    if (lv >= 8) {
      var osc2 = ac.createOscillator();
      var g2 = ac.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 1.5, now + 0.048);
      g2.gain.setValueAtTime(0.001, now + 0.048);
      g2.gain.linearRampToValueAtTime(0.18, now + 0.055);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc2.connect(g2);
      g2.connect(comp);
      osc2.start(now + 0.048);
      osc2.stop(now + 0.30);
    }
  }

  function playCleanse() {
    if (muted) return;
    var ac = ensureContext();
    if (!ac) return;
    var now = ac.currentTime;
    var osc = ac.createOscillator();
    var g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(1320, now + 0.22);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.20, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(comp);
    osc.start(now);
    osc.stop(now + 0.30);
  }

  function playShakeTube() {
    if (muted) return;
    var ac = ensureContext();
    if (!ac || !noiseBuf) return;
    var now = ac.currentTime;
    for (var i = 0; i < 4; i += 1) {
      var t = now + i * 0.045;
      var src = ac.createBufferSource();
      src.buffer = noiseBuf;
      var bpf = ac.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.frequency.value = 2200 + i * 380;
      bpf.Q.value = 5.5;
      var g = ac.createGain();
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.018);
      src.connect(bpf);
      bpf.connect(g);
      g.connect(comp);
      src.start(t);
      src.stop(t + 0.022);
    }
  }

  function playKoiFanfare() {
    if (muted) return;
    var ac = ensureContext();
    if (!ac) return;
    var now = ac.currentTime;
    var notes = [523, 587, 659, 784, 880, 1046];
    for (var i = 0; i < notes.length; i += 1) {
      var t = now + i * 0.055;
      var osc = ac.createOscillator();
      var g = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(notes[i], t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(g);
      g.connect(comp);
      osc.start(t);
      osc.stop(t + 0.38);
    }
  }

  function playRewardDing() {
    if (muted) return;
    var ac = ensureContext();
    if (!ac) return;
    var now = ac.currentTime;
    var notes = [659, 880, 1175];
    for (var i = 0; i < notes.length; i += 1) {
      var t = now + i * 0.06;
      var osc = ac.createOscillator();
      var g = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(comp);
      osc.start(t);
      osc.stop(t + 0.26);
    }
  }

  function vibrate(level, bridge) {
    if (!hapticEnabled) return;
    var now = Date.now();
    if (now - lastVibrateAt < 45) return;
    lastVibrateAt = now;
    if (level === 'long') {
      var miniTool = global.xhs && global.xhs.miniTool;
      if (miniTool && typeof miniTool.vibrateLong === 'function') {
        try { miniTool.vibrateLong(); } catch (e) {}
        return;
      }
      if (bridge) bridge.vibrateShort('heavy');
      return;
    }
    if (bridge) bridge.vibrateShort(level || 'light');
  }

  global.CyberMuyuAudio = {
    unlock: unlock,
    suspend: suspend,
    setMuted: setMuted,
    setHaptic: setHaptic,
    playMuyu: playMuyu,
    playSlide: playSlide,
    playMerge: playMerge,
    playCleanse: playCleanse,
    playShakeTube: playShakeTube,
    playKoiFanfare: playKoiFanfare,
    playRewardDing: playRewardDing,
    vibrate: vibrate
  };
}(window));
