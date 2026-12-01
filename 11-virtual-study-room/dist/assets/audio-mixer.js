(function (global) {
  'use strict';

  var SCHEDULER_INTERVAL_MS = 100;
  var SCHEDULE_AHEAD_SEC = 0.35;
  var HAPTIC_THROTTLE_MS = 60;
  var CROSSFADE_SEC = 0.35;

  var ctx = null;
  var masterGain = null;
  var compressor = null;
  var musicGain = null;
  var noiseTracks = {};
  var schedulerTimer = null;
  var resumeFallbackTimer = null;
  var nextNoteTime = 0;
  var stepIndex = 0;
  var isRunning = false;
  var bgmDesired = false;
  var lastHapticTs = 0;

  var currentPrefs = {
    muted: false,
    haptic: true,
    musicType: 'lofi',
    volumes: { music: 0.65, rain: 0.45, page: 0.25, fire: 0.20, clock: 0.15 }
  };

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
    var fadeSamples = Math.min(Math.floor((fadeSec || CROSSFADE_SEC) * buffer.sampleRate), Math.floor(src.length / 4));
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

  function createNoiseBuffer(audioCtx, type, targetLoopSec) {
    var sr = audioCtx.sampleRate || 44100;
    // 生成 targetLoopSec + CROSSFADE_SEC，经 applyCrossfadeLoop 截断后精确等于 targetLoopSec（如 clock 精确 4.000s，永不抢拍）
    var rawSec = (targetLoopSec || 4) + CROSSFADE_SEC;
    var len = Math.floor(sr * rawSec);
    var buffer = audioCtx.createBuffer(1, len, sr);
    var out = buffer.getChannelData(0);

    if (type === 'rain') {
      var b0 = 0, b1 = 0, b2 = 0;
      for (var i = 0; i < len; i += 1) {
        var white = Math.random() * 2 - 1;
        b0 = 0.997 * b0 + white * 0.029;
        b1 = 0.985 * b1 + white * 0.032;
        b2 = 0.950 * b2 + white * 0.048;
        out[i] = (b0 + b1 + b2 + white * 0.04) * 0.65;
      }
    } else if (type === 'fire') {
      var last = 0;
      for (var j = 0; j < len; j += 1) {
        var w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        var crackle = Math.random() < 0.0005 ? (Math.random() * 0.45 - 0.22) : 0;
        out[j] = last * 2.4 + crackle;
      }
    } else if (type === 'page') {
      var env = 0;
      for (var k = 0; k < len; k += 1) {
        if (k % Math.floor(sr * 0.65) === 0) env = 0.7;
        env *= 0.9994;
        out[k] = (Math.random() * 2 - 1) * (0.08 + env * 0.45);
      }
    } else {
      // 1 Hz 精确节拍：截断后恰好 4.000s = 4 拍，零漂移抢拍
      var period = Math.floor(sr * 1.0);
      for (var m = 0; m < len; m += 1) {
        var pos = m % period;
        if (pos < 420) {
          out[m] = Math.sin(pos * 0.22) * Math.exp(-pos / 75) * 0.45;
        } else {
          out[m] = 0;
        }
      }
    }
    return applyCrossfadeLoop(audioCtx, buffer, CROSSFADE_SEC);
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
      musicGain.gain.value = 0;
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
      gain.gain.value = 0;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);
      src.start(0);
      noiseTracks[name] = { src: src, filter: filter, gain: gain };
    } catch (err) { /* ignore */ }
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
    if (!ctx || currentPrefs.muted || !isRunning || !bgmDesired) return;
    var musicVol = (currentPrefs.volumes && currentPrefs.volumes.music) || 0;
    if (musicVol <= 0.01) {
      nextNoteTime = ctx.currentTime + 0.2;
      return;
    }
    while (nextNoteTime < ctx.currentTime + SCHEDULE_AHEAD_SEC) {
      if (currentPrefs.musicType === 'musicbox') {
        playMusicBoxNote(nextNoteTime, MUSICBOX_NOTES[stepIndex % MUSICBOX_NOTES.length]);
        nextNoteTime += 0.62;
      } else {
        playLofiChord(nextNoteTime, LOFI_CHORDS[stepIndex % LOFI_CHORDS.length], 1.65);
        nextNoteTime += 1.764;
      }
      stepIndex += 1;
    }
  }

  function startScheduler() {
    if (schedulerTimer || !ctx || currentPrefs.muted || !bgmDesired) return;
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
    if (currentPrefs.muted) {
      stopScheduler(); // 静音后立即停表，杜绝 100ms 定时器空转
    } else if (bgmDesired && ctx && ctx.state === 'running') {
      startScheduler();
    }
    if (!ctx || !masterGain) return;
    var now = ctx.currentTime;
    masterGain.gain.setTargetAtTime(currentPrefs.muted ? 0 : 0.85, now, 0.04);
    var activeScale = bgmDesired ? 1 : 0;
    if (musicGain) {
      musicGain.gain.setTargetAtTime(currentPrefs.volumes.music * activeScale, now, 0.04);
    }
    var keys = ['rain', 'page', 'fire', 'clock'];
    for (var i = 0; i < keys.length; i += 1) {
      var k = keys[i];
      if (noiseTracks[k] && noiseTracks[k].gain) {
        noiseTracks[k].gain.setTargetAtTime((currentPrefs.volumes[k] || 0) * 0.45 * activeScale, now, 0.05);
      }
    }
  }

  // 仅解锁 AudioContext 供短拟音/SFX 使用，不强行启动背景 Lo-Fi 音乐
  function unlockForSfx(prefs) {
    if (prefs) applyVolumes(prefs);
    var c = ensureContext();
    if (!c) return false;
    if (c.state === 'suspended' && typeof c.resume === 'function') {
      try { c.resume(); } catch (err) { /* ignore */ }
    }
    return true;
  }

  // 主动开启双轨伴学背景音乐与白噪音（开始专注 / 打开混音台调滑块时调用）
  function unlockAndApply(prefs) {
    bgmDesired = true;
    applyVolumes(prefs);
    var c = ensureContext();
    if (!c) return false;
    applyVolumes(prefs);
    if (c.state === 'running') {
      if (!currentPrefs.muted) startScheduler();
    } else if (c.state === 'suspended' && typeof c.resume === 'function') {
      try {
        var p = c.resume();
        if (p && typeof p.then === 'function') {
          p.then(function () { if (!currentPrefs.muted && bgmDesired) startScheduler(); }).catch(function () {});
        }
      } catch (err) { /* ignore */ }
    }
    return true;
  }

  function withUnlockedContext(fn) {
    if (currentPrefs.muted) return;
    var c = ensureContext();
    if (!c) return;
    if (c.state === 'suspended' && typeof c.resume === 'function') {
      try {
        var p = c.resume();
        if (p && typeof p.then === 'function') {
          p.then(function () { if (!currentPrefs.muted) fn(c); }).catch(function () {});
          return;
        }
      } catch (err) { /* ignore */ }
    }
    fn(c);
  }

  function playDeskPropAsmr(propType) {
    withUnlockedContext(function (c) {
      var now = c.currentTime;
      if (propType === 'keyboard') {
        [0, 0.045].forEach(function (off, idx) {
          var osc = c.createOscillator();
          var g = c.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(idx === 0 ? 1850 : 1220, now + off);
          g.gain.setValueAtTime(0.001, now + off);
          g.gain.linearRampToValueAtTime(0.11, now + off + 0.004);
          g.gain.exponentialRampToValueAtTime(0.001, now + off + 0.032);
          osc.connect(g); g.connect(masterGain);
          osc.start(now + off); osc.stop(now + off + 0.04);
        });
      } else if (propType === 'ice_cup') {
        [2100, 3150, 4280].forEach(function (freq, idx) {
          var osc = c.createOscillator();
          var g = c.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + idx * 0.03);
          g.gain.setValueAtTime(0.001, now + idx * 0.03);
          g.gain.linearRampToValueAtTime(0.07 / (idx + 1), now + idx * 0.03 + 0.008);
          g.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.03 + 0.24);
          osc.connect(g); g.connect(masterGain);
          osc.start(now + idx * 0.03); osc.stop(now + idx * 0.03 + 0.26);
        });
      } else if (propType === 'lamp') {
        [0, 0.035].forEach(function (off, idx) {
          var osc = c.createOscillator();
          var g = c.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(idx === 0 ? 640 : 980, now + off);
          g.gain.setValueAtTime(0.14, now + off);
          g.gain.exponentialRampToValueAtTime(0.001, now + off + 0.025);
          osc.connect(g); g.connect(masterGain);
          osc.start(now + off); osc.stop(now + off + 0.03);
        });
      } else if (propType === 'hourglass') {
        var buf = createNoiseBuffer(c, 'rain', 0.45);
        var src = c.createBufferSource(); src.buffer = buf;
        var filt = c.createBiquadFilter(); filt.type = 'bandpass';
        filt.frequency.setValueAtTime(2800, now);
        filt.frequency.exponentialRampToValueAtTime(1100, now + 0.38);
        var g2 = c.createGain();
        g2.gain.setValueAtTime(0.001, now);
        g2.gain.linearRampToValueAtTime(0.14, now + 0.08);
        g2.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
        src.connect(filt); filt.connect(g2); g2.connect(masterGain);
        src.start(now); src.stop(now + 0.44);
      } else {
        var buf2 = createNoiseBuffer(c, 'page', 0.22);
        var src2 = c.createBufferSource(); src2.buffer = buf2;
        var filt2 = c.createBiquadFilter(); filt2.type = 'highpass'; filt2.frequency.setValueAtTime(1600, now);
        var g3 = c.createGain();
        g3.gain.setValueAtTime(0.16, now);
        g3.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        src2.connect(filt2); filt2.connect(g3); g3.connect(masterGain);
        src2.start(now); src2.stop(now + 0.2);
      }
    });
  }

  function playToneSeq(notes, stepSec, waveType, peakGain) {
    withUnlockedContext(function (c) {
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
        osc.connect(g); g.connect(masterGain);
        osc.start(t); osc.stop(t + 0.38);
      }
    });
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
    if (resumeFallbackTimer) {
      global.clearTimeout(resumeFallbackTimer);
      resumeFallbackTimer = null;
    }
    if (ctx && typeof ctx.suspend === 'function' && ctx.state === 'running') {
      try { ctx.suspend(); } catch (err) { /* ignore */ }
    }
  }

  function resumeWithIosFallback(onNeedTapPill, onResumed) {
    if (!ctx || currentPrefs.muted || !bgmDesired) return;
    if (resumeFallbackTimer) {
      global.clearTimeout(resumeFallbackTimer);
      resumeFallbackTimer = null;
    }
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        var p = ctx.resume();
        if (p && typeof p.then === 'function') {
          p.then(function () {
            if (ctx && ctx.state === 'running' && !currentPrefs.muted && bgmDesired) {
              if (resumeFallbackTimer) {
                global.clearTimeout(resumeFallbackTimer);
                resumeFallbackTimer = null;
              }
              startScheduler();
              if (typeof onResumed === 'function') onResumed();
            }
          }).catch(function () {});
        }
      } catch (err) { /* ignore */ }
      resumeFallbackTimer = global.setTimeout(function () {
        resumeFallbackTimer = null;
        if (ctx && ctx.state === 'suspended' && !currentPrefs.muted && bgmDesired) {
          if (typeof onNeedTapPill === 'function') onNeedTapPill();
        } else if (ctx && ctx.state === 'running' && bgmDesired) {
          startScheduler();
          if (typeof onResumed === 'function') onResumed();
        }
      }, 150);
    } else if (ctx.state === 'running') {
      startScheduler();
      if (typeof onResumed === 'function') onResumed();
    }
  }

  function hasActiveTrack() {
    if (!ctx || !bgmDesired) return false;
    var v = currentPrefs.volumes || {};
    return (v.music || 0) > 0.01 || (v.rain || 0) > 0.01 || (v.page || 0) > 0.01 || (v.fire || 0) > 0.01 || (v.clock || 0) > 0.01;
  }

  var AudioMixer = {
    SCHEDULER_INTERVAL_MS: SCHEDULER_INTERVAL_MS,
    SCHEDULE_AHEAD_SEC: SCHEDULE_AHEAD_SEC,
    applyCrossfadeLoop: applyCrossfadeLoop,
    createNoiseBuffer: createNoiseBuffer,
    unlockForSfx: unlockForSfx,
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
    getState: function () { return { hasContext: !!ctx, state: ctx ? ctx.state : 'idle', muted: currentPrefs.muted, haptic: currentPrefs.haptic, schedulerActive: !!schedulerTimer }; }
  };

  global.AudioMixer = AudioMixer;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AudioMixer;
  }
}(typeof window !== 'undefined' ? window : globalThis));
