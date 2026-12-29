// audio.js — every sound is synthesized with WebAudio: granite rumble on
// pebbled ice, the clack of a takeout, broom swish, a soft club-room bell.
// No audio files, no network. Starts muted until the first user gesture.

let ctx = null;
let master = null;
let rumbleGain = null;
let sweepGain = null;
export let muted = false;

function ensureContext() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.8;
  master.connect(ctx.destination);

  // Looping filtered noise is both the stone's rumble and the brooms' swish;
  // the game rides the two gains by speed and sweeping effort.
  const noise = makeNoiseBuffer(ctx);
  const rumble = ctx.createBufferSource();
  rumble.buffer = noise;
  rumble.loop = true;
  const rumbleFilter = ctx.createBiquadFilter();
  rumbleFilter.type = 'lowpass';
  rumbleFilter.frequency.value = 240;
  rumbleGain = ctx.createGain();
  rumbleGain.gain.value = 0;
  rumble.connect(rumbleFilter).connect(rumbleGain).connect(master);
  rumble.start();

  const sweep = ctx.createBufferSource();
  sweep.buffer = noise;
  sweep.loop = true;
  sweep.playbackRate.value = 1.7;
  const sweepFilter = ctx.createBiquadFilter();
  sweepFilter.type = 'bandpass';
  sweepFilter.frequency.value = 2600;
  sweepFilter.Q.value = 0.7;
  sweepGain = ctx.createGain();
  sweepGain.gain.value = 0;
  sweep.connect(sweepFilter).connect(sweepGain).connect(master);
  sweep.start();
  return ctx;
}

function makeNoiseBuffer(audioCtx) {
  const length = audioCtx.sampleRate * 2;
  const buffer = audioCtx.createBuffer(1, length, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    last = last * 0.72 + white * 0.28; // brownish, like granite on pebble
    data[i] = last * 2.4;
  }
  return buffer;
}

export function unlockAudio() {
  const audio = ensureContext();
  if (audio && audio.state === 'suspended') audio.resume();
}

export function setMuted(value) {
  muted = value;
  if (master) master.gain.value = muted ? 0 : 0.8;
  return muted;
}

// Called every frame while a stone slides: speed 0..6 m/s, sweep 0..1.
export function slideSound(speed, sweep) {
  if (!ctx) return;
  const t = ctx.currentTime;
  rumbleGain.gain.setTargetAtTime(Math.min(0.5, speed * 0.11), t, 0.08);
  sweepGain.gain.setTargetAtTime(sweep * 0.16, t, 0.05);
}

export function hushSlide() {
  slideSound(0, 0);
}

// Granite meeting granite: a short bright clack scaled by impact speed.
export function clack(impact) {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1900 + Math.random() * 500, t);
  osc.frequency.exponentialRampToValueAtTime(700, t + 0.07);
  const gain = ctx.createGain();
  const level = Math.min(0.6, 0.12 + impact * 0.16);
  gain.gain.setValueAtTime(level, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
  osc.connect(gain).connect(master);
  osc.start(t);
  osc.stop(t + 0.16);
}

// The little brass bell the club rings when an end is scored.
export function endBell(points) {
  if (!ctx || muted) return;
  for (let i = 0; i < Math.min(points, 4); i++) {
    const t = ctx.currentTime + i * 0.22;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 1318;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.16, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + 0.75);
  }
}

// A soft wooden knock for menu choices and the hack.
export function knock() {
  if (!ctx || muted) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(220, t);
  osc.frequency.exponentialRampToValueAtTime(90, t + 0.09);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.25, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
  osc.connect(gain).connect(master);
  osc.start(t);
  osc.stop(t + 0.14);
}
