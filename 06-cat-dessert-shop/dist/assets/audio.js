(function (global) {
  'use strict';

  var ctx = null;
  var masterGain = null;
  var muted = false;
  var lastVibrateAt = 0;
  var pendingTimers = [];
  var bridgeRef = null;

  var PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5]; // C5 D5 E5 G5 A5 C6

  function setBridge(bridge) {
    bridgeRef = bridge;
  }

  function ensureContext() {
    var AudioCtx = global.AudioContext || global.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      try {
        ctx = new AudioCtx();
        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0 : 0.42;
        masterGain.connect(ctx.destination);
      } catch (err) {
        ctx = null;
        return null;
      }
    }
    if (ctx && ctx.state === 'suspended') {
      try {
        ctx.resume();
      } catch (err2) {
        // 忽略挂起恢复异常
      }
    }
    return ctx;
  }

  function unlock() {
    ensureContext();
  }

  function setMuted(nextMuted) {
    muted = !!nextMuted;
    if (masterGain && ctx) {
      try {
        masterGain.gain.setValueAtTime(muted ? 0 : 0.42, ctx.currentTime);
      } catch (err) {
        masterGain.gain.value = muted ? 0 : 0.42;
      }
    }
  }

  function isMuted() {
    return muted;
  }

  function suspend() {
    clearPendingTimers();
    if (ctx && ctx.state === 'running' && typeof ctx.suspend === 'function') {
      try {
        ctx.suspend();
      } catch (err) {
        // 忽略挂起异常
      }
    }
  }

  function clearPendingTimers() {
    for (var i = 0; i < pendingTimers.length; i += 1) {
      global.clearTimeout(pendingTimers[i]);
    }
    pendingTimers.length = 0;
  }

  function vibrate(type) {
    var now = Date.now();
    if (now - lastVibrateAt < 60) return;
    lastVibrateAt = now;
    if (bridgeRef && typeof bridgeRef.vibrateShort === 'function') {
      bridgeRef.vibrateShort(type || 'light');
    }
  }

  function tone(freqStart, freqEnd, duration, oscType, vol, delaySec) {
    if (muted) return;
    var ac = ensureContext();
    if (!ac || !masterGain) return;
    var now = ac.currentTime + (delaySec || 0);
    var osc = ac.createOscillator();
    var gain = ac.createGain();
    osc.type = oscType || 'sine';
    osc.frequency.setValueAtTime(Math.max(40, freqStart), now);
    if (freqEnd && freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol || 0.25, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function noiseBurst(duration, filterFreq, filterType, vol, delaySec) {
    if (muted) return;
    var ac = ensureContext();
    if (!ac || !masterGain) return;
    var sampleCount = Math.max(128, Math.floor(ac.sampleRate * duration));
    var buffer = ac.createBuffer(1, sampleCount, ac.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < sampleCount; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    var src = ac.createBufferSource();
    src.buffer = buffer;
    var filter = ac.createBiquadFilter();
    filter.type = filterType || 'highpass';
    filter.frequency.value = filterFreq || 1800;
    var gain = ac.createGain();
    var now = ac.currentTime + (delaySec || 0);
    gain.gain.setValueAtTime(vol || 0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  // S01: 点击母体吐出食材（噗啵）
  function playSpawn() {
    tone(240, 620, 0.09, 'sine', 0.24, 0);
    noiseBurst(0.04, 1200, 'lowpass', 0.08, 0.01);
    vibrate('light');
  }

  // S02 & S03: 二合成功 + Combo 升调叮咚
  function playMerge(level, combo) {
    var idx = Math.max(0, Math.min(PENTATONIC.length - 1, (level || 2) - 2));
    var base = PENTATONIC[idx];
    var semitoneBoost = Math.min(5, Math.max(0, (combo || 1) - 1));
    var freq = base * Math.pow(2, semitoneBoost / 12);
    tone(freq, freq * 1.01, 0.22, 'sine', 0.26, 0);
    tone(freq * 1.5, freq * 1.5, 0.18, 'triangle', 0.14, 0.055);
    if (combo >= 3) {
      tone(freq * 2, freq * 2.02, 0.16, 'sine', 0.12, 0.1);
    }
    vibrate((level >= 5 || combo >= 3) ? 'medium' : 'light');
  }

  // S04: 蛛网碎裂 / 锁链松脱
  function playWebBreak() {
    noiseBurst(0.055, 2200, 'highpass', 0.14, 0);
    tone(1480, 1480, 0.1, 'triangle', 0.12, 0.02);
    tone(1975, 1975, 0.12, 'triangle', 0.1, 0.06);
    vibrate('light');
  }

  // S05: 订单交付收星（收银叮铃）
  function playOrderComplete() {
    var notes = [659.25, 830.61, 987.77]; // E5 G#5 B5
    for (var i = 0; i < notes.length; i += 1) {
      tone(notes[i], notes[i], 0.22, 'triangle', 0.22, i * 0.065);
    }
    vibrate('medium');
  }

  // S06: 摸猫互动（呼噜 + 软糯轻喵）
  function playCatPet() {
    tone(110, 96, 0.24, 'triangle', 0.12, 0);
    tone(580, 760, 0.14, 'sine', 0.16, 0.06);
    tone(760, 520, 0.16, 'sine', 0.14, 0.19);
    vibrate('light');
  }

  // S07: 店铺装修落成（八音盒和弦）
  function playRenovate() {
    var notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
    for (var i = 0; i < notes.length; i += 1) {
      tone(notes[i], notes[i], 0.34, 'sine', 0.2, i * 0.075);
    }
    vibrate('heavy');
  }

  // S08: 解锁新图鉴 / 新猫 / Fever 触发
  function playUnlock() {
    var notes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.51];
    for (var i = 0; i < notes.length; i += 1) {
      tone(notes[i], notes[i], 0.3, 'triangle', 0.17, i * 0.055);
    }
    vibrate('heavy');
  }

  // S09: 拍照快门
  function playShutter() {
    noiseBurst(0.025, 1600, 'bandpass', 0.22, 0);
    noiseBurst(0.04, 2400, 'highpass', 0.16, 0.045);
    vibrate('medium');
  }

  // S10: 柔和无效提示（木鱼轻咚）
  function playSoftError() {
    tone(190, 130, 0.09, 'sine', 0.18, 0);
  }

  global.CatBakeryAudio = {
    setBridge: setBridge,
    unlock: unlock,
    setMuted: setMuted,
    isMuted: isMuted,
    suspend: suspend,
    clearPendingTimers: clearPendingTimers,
    playSpawn: playSpawn,
    playMerge: playMerge,
    playWebBreak: playWebBreak,
    playOrderComplete: playOrderComplete,
    playCatPet: playCatPet,
    playRenovate: playRenovate,
    playUnlock: playUnlock,
    playShutter: playShutter,
    playSoftError: playSoftError
  };
}(window));
