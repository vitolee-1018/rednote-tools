(function (global) {
  'use strict';

  var CC = global.ColorChallenge = global.ColorChallenge || {};

  // C 大调五声音阶跨两八度（Combo 1 ~ 11+ 递增）
  var PENTATONIC_HZ = [
    523.25, 587.33, 659.25, 783.99, 880.00,
    1046.50, 1174.66, 1318.51, 1567.98, 1760.00, 2093.00
  ];

  // 大九和弦琶音（10 连击 Fever / 破纪录）
  var FEVER_CHORD_HZ = [523.25, 659.25, 783.99, 987.77, 1174.66];

  var audioCtx = null;
  var audioOutput = null;
  var soundEnabled = true;
  var hapticEnabled = true;
  var lastVibrateMs = 0;
  var hapticTimerId = 0;

  // 动态 BPM 心跳节拍器状态
  var beatTimerId = 0;
  var beatTier = 0;       // 0=停, 1=112BPM, 2=136BPM, 3=164BPM
  var beatStep = 0;

  function ensureAudioContext() {
    if (!soundEnabled || document.hidden) return null;
    var Ctx = global.AudioContext || global.webkitAudioContext;
    if (!Ctx) return null;
    try {
      if (!audioCtx) {
        audioCtx = new Ctx();
        audioOutput = audioCtx.createGain();
        audioOutput.connect(audioCtx.destination);
      }
      audioOutput.gain.setValueAtTime(1, audioCtx.currentTime);
      if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
        audioCtx.resume().catch(function (err) { console.warn('[audio] resume failed', err.message); });
      }
      return audioCtx;
    } catch (err) {
      return null;
    }
  }

  // 首次用户点击时惰性解锁（兼容 iOS WKWebView 严格自动播放策略）
  function unlock() {
    ensureAudioContext();
  }

  function setSoundEnabled(enabled) {
    soundEnabled = !!enabled;
    if (audioOutput) audioOutput.gain.setValueAtTime(soundEnabled ? 1 : 0, audioCtx.currentTime);
    if (!soundEnabled) {
      stopHeartbeat();
    }
  }

  function isSoundEnabled() {
    return soundEnabled;
  }

  function setHapticEnabled(enabled) {
    hapticEnabled = !!enabled;
  }

  // ---------------------------------------------------------
  // 1. Web Audio 实时合成音效（0 KB 音频文件，规避白名单限制）
  // ---------------------------------------------------------
  function playTap() {
    var ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      // 口红磁吸盖「咔哒」双瞬态
      var osc1 = ctx.createOscillator();
      var g1 = ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(1250, now);
      osc1.frequency.exponentialRampToValueAtTime(920, now + 0.014);
      g1.gain.setValueAtTime(0.001, now);
      g1.gain.linearRampToValueAtTime(0.14, now + 0.002);
      g1.gain.exponentialRampToValueAtTime(0.0008, now + 0.022);
      osc1.connect(g1);
      g1.connect(audioOutput);
      osc1.start(now);
      osc1.stop(now + 0.026);

      var osc2 = ctx.createOscillator();
      var g2 = ctx.createGain();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(460, now);
      g2.gain.setValueAtTime(0.001, now);
      g2.gain.linearRampToValueAtTime(0.1, now + 0.002);
      g2.gain.exponentialRampToValueAtTime(0.0008, now + 0.024);
      osc2.connect(g2);
      g2.connect(audioOutput);
      osc2.start(now);
      osc2.stop(now + 0.028);
    } catch (err) {
      // 忽略异常
    }
  }

  function playCorrect(combo) {
    var ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      var idx = Math.max(0, Math.min(PENTATONIC_HZ.length - 1, (combo || 1) - 1));
      var freq = PENTATONIC_HZ[idx];
      var now = ctx.currentTime;

      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(240, now);
      hp.connect(audioOutput);

      // 基频水晶马林巴
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);
      osc.connect(gain);
      gain.connect(hp);
      osc.start(now);
      osc.stop(now + 0.23);

      // 2 倍频泛音增脆
      var over = ctx.createOscillator();
      var ogain = ctx.createGain();
      over.type = 'triangle';
      over.frequency.setValueAtTime(freq * 2, now);
      ogain.gain.setValueAtTime(0.001, now);
      ogain.gain.linearRampToValueAtTime(0.04, now + 0.005);
      ogain.gain.exponentialRampToValueAtTime(0.0008, now + 0.12);
      over.connect(ogain);
      ogain.connect(hp);
      over.start(now);
      over.stop(now + 0.13);
    } catch (err) {
      // 忽略异常
    }
  }

  function playFeverChord() {
    var ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      var baseNow = ctx.currentTime;
      for (var i = 0; i < FEVER_CHORD_HZ.length; i += 1) {
        var t = baseNow + i * 0.042;
        var f = FEVER_CHORD_HZ[i];
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.16, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.30);
        osc.connect(g);
        g.connect(audioOutput);
        osc.start(t);
        osc.stop(t + 0.32);

        // 柔和 3 倍频泛音增加鎏金亮色
        var o3 = ctx.createOscillator();
        var g3 = ctx.createGain();
        o3.type = 'sine';
        o3.frequency.setValueAtTime(f * 3, t);
        g3.gain.setValueAtTime(0.001, t);
        g3.gain.linearRampToValueAtTime(0.025, t + 0.006);
        g3.gain.exponentialRampToValueAtTime(0.0008, t + 0.14);
        o3.connect(g3);
        g3.connect(audioOutput);
        o3.start(t);
        o3.stop(t + 0.15);
      }
    } catch (err) {
      // 忽略异常
    }
  }

  function playWrong() {
    var ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      var lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.setValueAtTime(420, now);
      lpf.Q.setValueAtTime(1.2, now);
      lpf.connect(audioOutput);

      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(195, now);
      osc.frequency.linearRampToValueAtTime(112, now + 0.135);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.24, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.15);
      osc.connect(g);
      g.connect(lpf);
      osc.start(now);
      osc.stop(now + 0.16);
    } catch (err) {
      // 忽略异常
    }
  }

  function playFinishBell() {
    var ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      var tones = [
        { type: 'sine', f: 440, peak: 0.14 },
        { type: 'sine', f: 659.25, peak: 0.12 },
        { type: 'triangle', f: 220, peak: 0.10 }
      ];
      for (var i = 0; i < tones.length; i += 1) {
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = tones[i].type;
        osc.frequency.setValueAtTime(tones[i].f, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(tones[i].peak, now + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.44);
        osc.connect(g);
        g.connect(audioOutput);
        osc.start(now);
        osc.stop(now + 0.46);
      }
    } catch (err) {
      // 忽略异常
    }
  }

  // ---------------------------------------------------------
  // 2. 三档动态紧迫 BPM 心跳/滴答引擎（112 / 136 / 164 BPM）
  // ---------------------------------------------------------
  function playBeatPulse(tier, step) {
    var ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      var now = ctx.currentTime;
      var bpf = ctx.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.frequency.setValueAtTime(1100, now);
      bpf.Q.setValueAtTime(1.1, now);
      bpf.connect(audioOutput);

      if (tier === 1) {
        // 112 BPM 轻木鱼
        var o1 = ctx.createOscillator();
        var g1 = ctx.createGain();
        o1.type = 'sine';
        o1.frequency.setValueAtTime(880, now);
        g1.gain.setValueAtTime(0.001, now);
        g1.gain.linearRampToValueAtTime(0.05, now + 0.002);
        g1.gain.exponentialRampToValueAtTime(0.0008, now + 0.02);
        o1.connect(g1);
        g1.connect(bpf);
        o1.start(now);
        o1.stop(now + 0.024);
      } else if (tier === 2) {
        // 136 BPM 双连滴答（高/低交替）
        var o2 = ctx.createOscillator();
        var g2 = ctx.createGain();
        o2.type = 'triangle';
        o2.frequency.setValueAtTime(step % 2 === 0 ? 920 : 740, now);
        g2.gain.setValueAtTime(0.001, now);
        g2.gain.linearRampToValueAtTime(0.08, now + 0.002);
        g2.gain.exponentialRampToValueAtTime(0.0008, now + 0.022);
        o2.connect(g2);
        g2.connect(bpf);
        o2.start(now);
        o2.stop(now + 0.026);
      } else if (tier === 3) {
        // 164 BPM 急促心跳（高频滴答 + 低频胸腔心跳）
        var o3a = ctx.createOscillator();
        var g3a = ctx.createGain();
        o3a.type = 'triangle';
        o3a.frequency.setValueAtTime(660, now);
        g3a.gain.setValueAtTime(0.001, now);
        g3a.gain.linearRampToValueAtTime(0.09, now + 0.002);
        g3a.gain.exponentialRampToValueAtTime(0.0008, now + 0.026);
        o3a.connect(g3a);
        g3a.connect(bpf);
        o3a.start(now);
        o3a.stop(now + 0.03);

        var o3b = ctx.createOscillator();
        var g3b = ctx.createGain();
        o3b.type = 'sine';
        o3b.frequency.setValueAtTime(110, now);
        o3b.frequency.exponentialRampToValueAtTime(68, now + 0.035);
        g3b.gain.setValueAtTime(0.001, now);
        g3b.gain.linearRampToValueAtTime(0.12, now + 0.004);
        g3b.gain.exponentialRampToValueAtTime(0.0008, now + 0.045);
        o3b.connect(g3b);
        g3b.connect(audioOutput);
        o3b.start(now);
        o3b.stop(now + 0.05);
      }
    } catch (err) {
      // 忽略异常
    }
  }

  function stopHeartbeat() {
    if (beatTimerId) {
      global.clearInterval(beatTimerId);
      beatTimerId = 0;
    }
    beatTier = 0;
  }

  function updateHeartbeat(isPlaying, timeLeft, combo) {
    if (!isPlaying || !soundEnabled || timeLeft <= 0) {
      stopHeartbeat();
      return;
    }
    var nextTier = 0;
    if (timeLeft <= 5.0) nextTier = 3;
    else if (timeLeft <= 10.0) nextTier = 2;
    else if (combo >= 8) nextTier = 1;

    if (nextTier === beatTier) return;
    stopHeartbeat();
    if (nextTier === 0) return;

    beatTier = nextTier;
    beatStep = 0;
    var bpm = nextTier === 3 ? 164 : (nextTier === 2 ? 136 : 112);
    var intervalMs = Math.round(60000 / bpm);
    playBeatPulse(beatTier, beatStep);
    beatTimerId = global.setInterval(function () {
      beatStep += 1;
      playBeatPulse(beatTier, beatStep);
    }, intervalMs);
  }

  // ---------------------------------------------------------
  // 3. 原生触感反馈 vibrateShort（客户端 9.50+，60ms 节流）
  // ---------------------------------------------------------
  function triggerVibrate(type) {
    if (!hapticEnabled || document.hidden) return;
    var now = Date.now();
    if (now - lastVibrateMs < 60) return;
    lastVibrateMs = now;
    var bridge = CC.Bridge || (global.RednoteBridge && global.RednoteBridge.getActive());
    if (bridge && typeof bridge.vibrateShort === 'function') {
      bridge.vibrateShort(type);
    }
  }

  function hapticCorrect(combo, reactionSec, isFeverMilestone) {
    if (isFeverMilestone) {
      triggerVibrate('medium');
      if (hapticTimerId) global.clearTimeout(hapticTimerId);
      hapticTimerId = global.setTimeout(function () {
        hapticTimerId = 0;
        lastVibrateMs = 0;
        triggerVibrate('light');
      }, 110);
    } else if (reactionSec <= 1.0) {
      triggerVibrate('medium');
    } else {
      triggerVibrate('light');
    }
  }

  function hapticWrong() {
    triggerVibrate('heavy');
  }

  function hapticCountdownTick() {
    triggerVibrate('light');
  }

  function hapticFinish(isHighlight) {
    if (isHighlight) {
      triggerVibrate('medium');
      if (hapticTimerId) global.clearTimeout(hapticTimerId);
      hapticTimerId = global.setTimeout(function () {
        hapticTimerId = 0;
        lastVibrateMs = 0;
        triggerVibrate('light');
      }, 110);
    } else {
      triggerVibrate('heavy');
    }
  }

  function stopFeedback() {
    stopHeartbeat();
    if (audioOutput) audioOutput.gain.setValueAtTime(0, audioCtx.currentTime);
    if (hapticTimerId) global.clearTimeout(hapticTimerId);
    hapticTimerId = 0;
  }

  // 切后台自动挂起音频上下文与心跳节拍器
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      stopFeedback();
      if (audioCtx && audioCtx.state === 'running' && typeof audioCtx.suspend === 'function') {
        audioCtx.suspend().catch(function (err) { console.warn('[audio] suspend failed', err.message); });
      }
    } else if (soundEnabled && audioCtx && audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
      audioCtx.resume().catch(function (err) { console.warn('[audio] resume failed', err.message); });
    }
  });

  CC.Audio = {
    unlock: unlock,
    setSoundEnabled: setSoundEnabled,
    isSoundEnabled: isSoundEnabled,
    setHapticEnabled: setHapticEnabled,
    playTap: playTap,
    playCorrect: playCorrect,
    playFeverChord: playFeverChord,
    playWrong: playWrong,
    playFinishBell: playFinishBell,
    updateHeartbeat: updateHeartbeat,
    stopHeartbeat: stopHeartbeat,
    stopFeedback: stopFeedback,
    hapticCorrect: hapticCorrect,
    hapticWrong: hapticWrong,
    hapticCountdownTick: hapticCountdownTick,
    hapticFinish: hapticFinish
  };
}(window));