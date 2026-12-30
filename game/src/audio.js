// Pebble & Pine Curling — every sound is synthesized with WebAudio:
// granite rumbling over pebble, the clack of a takeout, brush swishes,
// the hush before a measure and the little chime when an end is scored.
// No audio files, no network; the context wakes on the first click.

(function (global) {
  'use strict';

  var ctx = null, master = null, muted = false;
  var rumbleGain = null, rumbleFilter = null, sweepGain = null;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
    startLoops();
    return true;
  }

  function noiseBuffer(seconds) {
    var len = Math.floor(ctx.sampleRate * seconds);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  // Two looping beds: the stone's rumble (low, follows its speed) and
  // the brushes (bright swish, follows the sweepers' effort).
  function startLoops() {
    var rumble = ctx.createBufferSource();
    rumble.buffer = noiseBuffer(2); rumble.loop = true;
    rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass'; rumbleFilter.frequency.value = 240;
    rumbleGain = ctx.createGain(); rumbleGain.gain.value = 0;
    rumble.connect(rumbleFilter); rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(master); rumble.start();

    var sweep = ctx.createBufferSource();
    sweep.buffer = noiseBuffer(1.5); sweep.loop = true;
    var sweepFilter = ctx.createBiquadFilter();
    sweepFilter.type = 'bandpass'; sweepFilter.frequency.value = 2600;
    sweepFilter.Q.value = 0.7;
    sweepGain = ctx.createGain(); sweepGain.gain.value = 0;
    sweep.connect(sweepFilter); sweepFilter.connect(sweepGain);
    sweepGain.connect(master); sweep.start();
  }

  // Called every frame while a stone slides.
  function slide(speed, sweeping) {
    if (!ctx) return;
    var t = ctx.currentTime;
    var level = Math.min(0.5, speed / 700);
    rumbleGain.gain.setTargetAtTime(level, t, 0.08);
    rumbleFilter.frequency.setTargetAtTime(160 + speed * 0.9, t, 0.1);
    sweepGain.gain.setTargetAtTime(sweeping ? 0.16 : 0, t, 0.05);
  }

  function hush() {
    if (!ctx) return;
    var t = ctx.currentTime;
    rumbleGain.gain.setTargetAtTime(0, t, 0.12);
    sweepGain.gain.setTargetAtTime(0, t, 0.05);
  }

  function tone(freq, dur, type, gain, when, slideTo) {
    if (!ctx) return;
    var t = ctx.currentTime + (when || 0);
    var osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain || 0.18, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(master);
    osc.start(t); osc.stop(t + dur + 0.05);
  }

  // Granite on granite: a hard clack whose pitch falls with the weight
  // of the hit, plus a short body thump underneath.
  function clack(power) {
    if (!ctx) return;
    var p = Math.min(1, power / 320);
    tone(1500 - p * 700, 0.09, 'triangle', 0.12 + p * 0.3, 0, 500);
    tone(210 - p * 60, 0.16, 'sine', 0.1 + p * 0.22, 0, 90);
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer(0.08);
    var f = ctx.createBiquadFilter();
    f.type = 'highpass'; f.frequency.value = 1800;
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.05 + p * 0.2, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.08);
    src.connect(f); f.connect(g); g.connect(master); src.start();
  }

  function release() { tone(320, 0.14, 'sine', 0.07, 0, 190); }
  function click() { tone(880, 0.05, 'triangle', 0.06); }
  function turn() { tone(520, 0.07, 'triangle', 0.07); tone(780, 0.07, 'triangle', 0.06, 0.06); }

  // The end is scored: a small clubhouse chime, rising for Pine,
  // falling for Slate, longer the bigger the score.
  function scored(team, points) {
    var base = team === 0 ? [523, 659, 784] : [392, 330, 262];
    base.forEach(function (f, i) { tone(f, 0.5, 'sine', 0.14, i * 0.13); });
    if (points >= 3) tone(team === 0 ? 1047 : 196, 0.8, 'sine', 0.13, 0.42);
  }

  function blankEnd() { tone(440, 0.35, 'sine', 0.09); tone(440, 0.35, 'sine', 0.07, 0.3); }

  function toggleMute() {
    muted = !muted;
    if (master) master.gain.value = muted ? 0 : 0.55;
    return muted;
  }

  global.PPCAudio = {
    ensure: ensure, slide: slide, hush: hush, clack: clack,
    release: release, click: click, turn: turn, scored: scored,
    blankEnd: blankEnd, toggleMute: toggleMute,
    isMuted: function () { return muted; },
  };
})(typeof window !== 'undefined' ? window : globalThis);
