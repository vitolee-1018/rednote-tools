(function (global) {
  'use strict';

  var SCHEDULER_INTERVAL_MS = 100;
  var SCHEDULE_AHEAD_SEC = 0.35;
  var HAPTIC_THROTTLE_MS = 60;

  var ctx = null;
  var masterGain = null;
  var compressor = null;
  var musicGain = null;
  var noiseTracks = {};
  var schedulerTimer = null;
  var nextNoteTime = 0;
  var stepIndex = 0;
  var isRunning = false;
  var lastHapticTs = 0;

  var currentPrefs = {
    muted: false,
    haptic: true,
    musicType: 'lofi',
    volumes: { music: 0.65, rain: 0.45, page: 0.25, fire: 0.20, clock: 0.15 }
  };

  // Lo-Fi 和弦进行：Cmaj7 -> Am7 -> Fmaj7 -> G7（Hz）
  var LOFI_CHORDS = [
    [261.63, 329.63, 392.00, 493.88],
    [220.00, 261.63, 329.63, 392.00],
    [174.61, 220.00, 261.63, 329.63],
    [196.00, 246.94, 293.66, 349.23]
  ];
  var MUSICBOX_NOTES = [523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 880.00, 659.25];

  function applyCrossfadeLoop(audioCtx, buffer, fadeSec) {
    if (!buffer || typeof buffer.getChannelData !== 'function') return buffer;
    var src = buffer.getChannelData(0);
    var fadeSamples = Math.min(Math.floor((fadeSec || 0.4) * buffer.sampleRate), Math.floor(src.length / 4));
    var outLen = src.length - fadeSamples;
    if (!audioCtx || typeof audioCtx.createBuffer !== 'function' || outLen <= 0) {
      return buffer;
    }
    var outBuf = audioCtx.createBuffer(1, outLen, buffer.sampleRate);
    var dst = outBuf.getChannelData(0);
    for (var i = 0; i < outLen; i += 1) {
      if (i < fadeSamples) {
        var t = i / fadeSamples;
        var fadeIn = Math.sin(t * Math.PI * 0.5);
        var fadeOut = Math.cos(t * Math.PI * 0.5);
        dst[i] = src[i] * fadeIn + src[outLen + i] * fadeOut;
      } else {
        dst[i] = src[i];
      }
    }
    return outBuf;
  }

  function createNoiseBuffer(audioCtx, type, durationSec) {
    var sr = audioCtx.sampleRate || 44100;
    var len = Math.floor(sr * (durationSec || 4));
    var buffer = audioCtx.createBuffer(1, len, sr);
    var out = buffer.getChannelData(0);

    if (type === 'rain') {
      // Pink-ish rain noise
      var b0 = 0, b1 = 0, b2 = 0;
      for (var i = 0; i < len; i += 1) {
        var white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        out[i] = (b0 + b1 + b2 + white * 0.04) * 0.65;
      }
    } else if (type === 'fire') {
      // Warm brown noise + soft crackle
      var last = 0;
      for (var j = 0; j < len; j += 1) {
        var w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        var crackle = Math.random() < 0.0005 ? (Math.random() * 0.45 - 0.22) : 0;
        out[j] = last * 2.4 + crackle;
      }
    } else if (type === 'page') {
      // Soft writing/page rustle
      var env = 0;
      for (var k = 0; k < len; k += 1) {
        if (k % Math.floor(sr * 0.65) === 0) env = 0.7;
        env *= 0.9994;
        out[k] = (Math.random() * 2 - 1) * (0.08 + env * 0.45);
      }
    } else {
      // Gentle mechanical clock tick (1 Hz)
      var period = Math.floor(sr * 1.0);
      for (var m = 0; m < len; m += 1) {
        var pos = m % period;
        if (pos < 420) {
          var decay = Math.exp(-pos / 75);
          out[m] = Math.sin(pos * 0.22) * decay * 0.45;
        } else {
          out[m] = 0;
        }
      }
    }
    return applyCrossfadeLoop(audioCtx, buffer, 0.35);
  }

  function ensureContext() {
    if (ctx) return ctx;
    var AudioCtx = global.AudioContext || global.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = currentPrefs.muted ? 0 : 0.85;

      if (typeof ctx.createDynamicsCompressor === 'function') {
        compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 4;
        masterGain.connect(compressor);
        compressor.connect(ctx.destination);
      } else {
        masterGain.connect(ctx.destination);
      }

      musicGain = ctx.createGain();
      musicGain.gain.value = (currentPrefs.volumes && currentPrefs.volumes.music) || 0.65;
      musicGain.connect(masterGain);

      setupNoiseTrack('rain', 'bandpass', 1100, 0.7);
      setupNoiseTrack('page', 'bandpass', 2400, 1.2);
      setupNoiseTrack('fire', 'lowpass', 380, 0.8);
      setupNoiseTrack('clock', 'highpass', 600, 0.7);
      return ctx;
    } catch (err) {
      ctx = null;
      return null;
    }
  }

  function setupNoiseTrack(name, filterType, freq, q) {
    if (!ctx || noiseTracks[name]) return;
    try {
      var buf = createNoiseBuffer(ctx, name, 4);
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      var filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = freq;
      filter.Q.value = q;

      var gain = ctx.createGain();
      var vol = (currentPrefs.volumes && typeof currentPrefs.volumes[name] === 'number')
        ? currentPrefs.volumes[name]
        : 0.2;
      gain.gain.value = vol * 0.45;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      src.start(0);
      noiseTracks[name] = { src: src, filter: filter, gain: gain };
    } catch (err) {
      // 忽略老机型个别节点异常
    }
  }

  function playLofiChord(time, freqs, duration) {
    if (!ctx || !musicGain) return;
    for (var i = 0; i < freqs.length; i += 1) {
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freqs[i], time);
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(0.075 / (i * 0.25 + 1), time + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0008, time + duration);
      osc.connect(g);
      g.connect(musicGain);
      osc.start(time);
      osc.stop(time + duration + 0.05);
    }
  }

  function playMusicBoxNote(time, freq) {
    if (!ctx || !musicGain) return;
    var osc = ctx.createOscillator();
    var over = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'sine';
    over.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    over.frequency.setValueAtTime(freq * 2, time);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.09, time + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, time + 1.35);
    osc.connect(g);
    over.connect(g);
    g.connect(musicGain);
    osc.start(time);
    over.start(time);
    osc.stop(time + 1.4);
    over.stop(time + 1.4);
  }

  function scheduleMusicBar() {
    if (!ctx || currentPrefs.muted || !isRunning) return;
    var musicVol = (currentPrefs.volumes && currentPrefs.volumes.music) || 0;
    if (musicVol <= 0.01) {
      nextNoteTime = ctx.currentTime + 0.2;
      return;
    }
    while (nextNoteTime < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      if (currentPrefs.musicType === 'musicbox') {
        var note = MUSICBOX_NOTES[stepIndex % MUSICBOX_NOTES.length];
        playMusicBoxNote(nextNoteTime, note);
        nextNoteTime += 0.62;
      } else {
        // Lo-Fi 暖调电钢 BPM=68 (每半小节 ~1.76s)
        var chord = LOFI_CHORDS[stepIndex % LOFI_CHORDS.length];
        playLofiChord(nextNoteTime, chord, 1.65);
        nextNoteTime += 1.764;
      }
      stepIndex += 1;
    }
  }

  function startScheduler() {
    if (schedulerTimer || !ctx) return;
    isRunning = true;
    nextNoteTime = ctx.currentTime + 0.06;
    schedulerTimer = global.setInterval(scheduleMusicBar, SCHEDULER_INTERVAL_MS);
  }

  function stopScheduler() {
    isRunning = false;
    if (schedulerTimer) {
      global.clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
  }

  function applyVolumes(prefs) {
    if (prefs) {
      currentPrefs.muted = !!prefs.muted;
      currentPrefs.haptic = prefs.haptic !== false;
      currentPrefs.musicType = prefs.musicType === 'musicbox' ? 'musicbox' : 'lofi';
      if (prefs.volumes) {
        currentPrefs.volumes = {
          music: Number(prefs.volumes.music) || 0,
          rain: Number(prefs.volumes.rain) || 0,
          page: Number(prefs.volumes.page) || 0,
          fire: Number(prefs.volumes.fire) || 0,
          clock: Number(prefs.volumes.clock) || 0
        };
      }
    }
    if (!ctx || !masterGain) return;
    var now = ctx.currentTime;
    masterGain.gain.setTargetAtTime(currentPrefs.muted ? 0 : 0.85, now, 0.04);
    if (musicGain) {
      musicGain.gain.setTargetAtTime(currentPrefs.volumes.music, now, 0.04);
    }
    var keys = ['rain', 'page', 'fire', 'clock'];
    for (var i = 0; i < keys.length; i += 1) {
      var k = keys[i];
      if (noiseTracks[k] && noiseTracks[k].gain) {
        noiseTracks[k].gain.setTargetAtTime((currentPrefs.volumes[k] || 0) * 0.45, now, 0.05);
      }
    }
  }

  function unlockAndApply(prefs) {
    applyVolumes(prefs);
    var c = ensureContext();
    if (!c) return false;
    applyVolumes(prefs);
    if (c.state === 'suspended' && typeof c.resume === 'function') {
      try { c.resume(); } catch (err) { /* ignore */ }
    }
    startScheduler();
    return true;
  }

  // 5 组桌面摆件 ASMR 拟音
  function playDeskPropAsmr(propType) {
    if (currentPrefs.muted) return;
    var c = ensureContext();
    if (!c || c.state === 'suspended') return;
    var now = c.currentTime;

    if (propType === 'keyboard') {
      // 青轴机械键盘双脉冲咔嗒
      [0, 0.045].forEach(function (off, idx) {
        var osc = c.createOscillator();
        var g = c.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(idx === 0 ? 1850 : 1220, now + off);
        g.gain.setValueAtTime(0.001, now + off);
        g.gain.linearRampToValueAtTime(0.11, now + off + 0.004);
        g.gain.exponentialRampToValueAtTime(0.001, now + off + 0.032);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(now + off);
        osc.stop(now + off + 0.04);
      });
    } else if (propType === 'ice_cup') {
      // 冰块碰杯高频清脆泛音
      [2100, 3150, 4280].forEach(function (freq, idx) {
        var osc = c.createOscillator();
        var g = c.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.03);
        g.gain.setValueAtTime(0.001, now + idx * 0.03);
        g.gain.linearRampToValueAtTime(0.07 / (idx + 1), now + idx * 0.03 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.03 + 0.24);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(now + idx * 0.03);
        osc.stop(now + idx * 0.03 + 0.26);
      });
    } else if (propType === 'lamp') {
      // 台灯双段机械开关咔嗒
      [0, 0.035].forEach(function (off, idx) {
        var osc = c.createOscillator();
        var g = c.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(idx === 0 ? 640 : 980, now + off);
        g.gain.setValueAtTime(0.14, now + off);
        g.gain.exponentialRampToValueAtTime(0.001, now + off + 0.025);
        osc.connect(g);
        g.connect(masterGain);
        osc.start(now + off);
        osc.stop(now + off + 0.03);
      });
    } else if (propType === 'hourglass') {
      // 沙漏粉噪带通缓扫
      var buf = createNoiseBuffer(c, 'rain', 0.45);
      var src = c.createBufferSource();
      src.buffer = buf;
      var filt = c.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(2800, now);
      filt.frequency.exponentialRampToValueAtTime(1100, now + 0.38);
      var g2 = c.createGain();
      g2.gain.setValueAtTime(0.001, now);
      g2.gain.linearRampToValueAtTime(0.14, now + 0.08);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      src.connect(filt);
      filt.connect(g2);
      g2.connect(masterGain);
      src.start(now);
      src.stop(now + 0.44);
    } else {
      // calendar 撕页短噪包络
      var buf2 = createNoiseBuffer(c, 'page', 0.22);
      var src2 = c.createBufferSource();
      src2.buffer = buf2;
      var filt2 = c.createBiquadFilter();
      filt2.type = 'highpass';
      filt2.frequency.setValueAtTime(1600, now);
      var g3 = c.createGain();
      g3.gain.setValueAtTime(0.16, now);
      g3.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      src2.connect(filt2);
      filt2.connect(g3);
      g3.connect(masterGain);
      src2.start(now);
      src2.stop(now + 0.2);
    }
  }

  function playToneSeq(notes, stepSec, waveType, peakGain) {
    if (currentPrefs.muted) return;
    var c = ensureContext();
    if (!c || c.state === 'suspended') return;
    var now = c.currentTime;
    for (var i = 0; i < notes.length; i += 1) {
      var t = now + i * (stepSec || 0.075);
      var osc = c.createOscillator();
      var g = c.createGain();
      osc.type = waveType || 'sine';
      osc.frequency.setValueAtTime(notes[i], t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(peakGain || 0.10, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.35);
      osc.connect(g);
      g.connect(masterGain);
      osc.start(t);
      osc.stop(t + 0.38);
    }
  }

  function playUiClick() { playToneSeq([587.33], 0.04, 'triangle', 0.07); }
  function playCheer() { playToneSeq([523.25, 659.25, 783.99], 0.06, 'sine', 0.09); }
  function playPetPurr() { playToneSeq([392.00, 493.88, 587.33], 0.07, 'triangle', 0.08); }
  function playWatering() { playToneSeq([659.25, 880.00, 1046.50], 0.06, 'sine', 0.08); }
  function playCompleteChime() { playToneSeq([523.25, 659.25, 783.99, 987.77, 1174.66], 0.09, 'sine', 0.12); }
  function playShakeDrink() { playDeskPropAsmr('ice_cup'); }
  function playGachaReveal(rarity) {
    if (rarity === 'SSR') playToneSeq([523.25, 659.25, 783.99, 1046.5, 1318.5], 0.08, 'triangle', 0.13);
    else if (rarity === 'SR') playToneSeq([523.25, 659.25, 783.99, 1046.5], 0.07, 'sine', 0.11);
    else playToneSeq([523.25, 659.25], 0.07, 'sine', 0.09);
  }

  // 触感节流（60ms），与静音完全解耦
  function triggerHaptic(level) {
    if (!currentPrefs.haptic) return;
    var now = Date.now();
    if (now - lastHapticTs < HAPTIC_THROTTLE_MS) return;
    lastHapticTs = now;
    var bridge = global.RednoteBridge && global.RednoteBridge.getActive ? global.RednoteBridge.getActive() : null;
    if (bridge && typeof bridge.vibrateShort === 'function') {
      bridge.vibrateShort(level || 'light');
    }
  }

  function suspendForBackground() {
    stopScheduler();
    if (ctx && typeof ctx.suspend === 'function' && ctx.state === 'running') {
      try { ctx.suspend(); } catch (err) { /* ignore */ }
    }
  }

  function resumeWithIosFallback(onNeedTapPill) {
    if (!ctx || currentPrefs.muted) return;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try { ctx.resume(); } catch (err) { /* ignore */ }
      global.setTimeout(function () {
        if (ctx && ctx.state === 'suspended' && !currentPrefs.muted) {
          if (typeof onNeedTapPill === 'function') onNeedTapPill();
        } else if (ctx && ctx.state === 'running') {
          startScheduler();
        }
      }, 150);
    } else if (ctx.state === 'running') {
      startScheduler();
    }
  }

  function hasActiveTrack() {
    if (!ctx) return false;
    var v = currentPrefs.volumes || {};
    return (v.music || 0) > 0.01 || (v.rain || 0) > 0.01 || (v.page || 0) > 0.01 || (v.fire || 0) > 0.01 || (v.clock || 0) > 0.01;
  }

  var AudioMixer = {
    SCHEDULER_INTERVAL_MS: SCHEDULER_INTERVAL_MS,
    SCHEDULE_AHEAD_SEC: SCHEDULE_AHEAD_SEC,
    applyCrossfadeLoop: applyCrossfadeLoop,
    unlockAndApply: unlockAndApply,
    applyVolumes: applyVolumes,
    stopScheduler: stopScheduler,
    hasActiveTrack: hasActiveTrack,
    playDeskPropAsmr: playDeskPropAsmr,
    playUiClick: playUiClick,
    playCheer: playCheer,
    playPetPurr: playPetPurr,
    playWatering: playWatering,
    playCompleteChime: playCompleteChime,
    playShakeDrink: playShakeDrink,
    playGachaReveal: playGachaReveal,
    triggerHaptic: triggerHaptic,
    suspendForBackground: suspendForBackground,
    resumeWithIosFallback: resumeWithIosFallback,
    getState: function () { return { hasContext: !!ctx, state: ctx ? ctx.state : 'idle', muted: currentPrefs.muted, haptic: currentPrefs.haptic }; }
  };

  global.AudioMixer = AudioMixer;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AudioMixer;
  }
}(typeof window !== 'undefined' ? window : globalThis));
