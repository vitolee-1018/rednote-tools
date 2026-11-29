(function (global) {
  'use strict';

  var ctx = null;
  var muted = false;
  var bridgeRef = null;

  function init(bridge) {
    bridgeRef = bridge;
  }

  function ensureCtx() {
    if (muted) return null;
    if (!ctx) {
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        ctx = new AudioCtx();
      } catch (e) {
        return null;
      }
    }
    if (ctx.state === 'suspended') {
      try { ctx.resume(); } catch (e2) {}
    }
    return ctx;
  }

  function unlock() {
    ensureCtx();
  }

  function setMuted(flag) {
    muted = !!flag;
    if (muted && ctx && ctx.state === 'running') {
      try { ctx.suspend(); } catch (e) {}
    }
  }

  function isMuted() {
    return muted;
  }

  function suspendForBackground() {
    if (ctx && ctx.state === 'running') {
      try { ctx.suspend(); } catch (e) {}
    }
  }

  function playTone(freq, dur, type, gainVal, slideTo) {
    var c = ensureCtx();
    if (!c) return;
    try {
      var now = c.currentTime;
      var osc = c.createOscillator();
      var g = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + dur);
      }
      g.gain.setValueAtTime(gainVal || 0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch (e) {}
  }

  function playTap() {
    playTone(580, 0.055, 'triangle', 0.12, 320);
    if (bridgeRef) bridgeRef.vibrateShort('light');
  }

  function playPunchIn() {
    playTone(880, 0.08, 'square', 0.12);
    global.setTimeout(function () { playTone(1174, 0.12, 'square', 0.12); }, 70);
    if (bridgeRef) bridgeRef.vibrateShort('medium');
  }

  function playPass(isPerfect) {
    playTone(523, 0.09, 'triangle', 0.16);
    global.setTimeout(function () { playTone(isPerfect ? 987 : 659, 0.14, 'triangle', 0.18); }, 65);
    if (bridgeRef) bridgeRef.vibrateShort(isPerfect ? 'medium' : 'light');
  }

  function playFail() {
    playTone(220, 0.18, 'sawtooth', 0.18, 110);
    if (bridgeRef) bridgeRef.vibrateShort('heavy');
  }

  function playAlert() {
    playTone(740, 0.07, 'square', 0.10);
    global.setTimeout(function () { playTone(740, 0.07, 'square', 0.10); }, 110);
  }

  function playMeltdown() {
    playTone(150, 0.45, 'sawtooth', 0.22, 55);
    global.setTimeout(function () { playTone(190, 0.35, 'square', 0.18, 70); }, 180);
    if (bridgeRef && typeof bridgeRef.vibrateShort === 'function') {
      bridgeRef.vibrateShort('heavy');
    }
  }

  global.SlackingAudio = {
    init: init,
    unlock: unlock,
    setMuted: setMuted,
    isMuted: isMuted,
    suspendForBackground: suspendForBackground,
    playTap: playTap,
    playPunchIn: playPunchIn,
    playPass: playPass,
    playFail: playFail,
    playAlert: playAlert,
    playMeltdown: playMeltdown
  };
}(window));
