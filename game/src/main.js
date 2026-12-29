// main.js — boots Pebble & Pine Curling Club, runs the frame loop, steers
// the broadcast camera (house view, following a running stone, house inset),
// and stages deterministic scenes for screenshots via ?shot=cover|aim|score|menu.

import { SHEET } from './sheet.js';
import { makeStone, launch, stepStones, speedForStop, clamp } from './physics.js';
import {
  createMatch, startMatch, nextEnd, playerDeliver, updateSlide, updateAi,
  decayTrail, clampAim, weightStopX, TIME_SCALE,
} from './game.js';
import { DIFFICULTY } from './ai.js';
import { drawScene, MENU_LAYOUT, VIEW } from './render.js';
import { Input } from './input.js';
import * as audio from './audio.js';

const canvas = document.getElementById('rink');
const ctx = canvas.getContext('2d');
const input = new Input(canvas);
const match = createMatch({ endsTotal: 6, difficulty: 'provincial' });

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
if (shot) {
  document.body.classList.add('shot');
  stageShot(shot);
}

let lastTime = performance.now();
let clock = 0;
let chargingWith = null;

function frame(now) {
  const rawDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  if (!shot) {
    clock += rawDt;
    if (!match.paused) update(rawDt);
  }
  drawScene(ctx, match, { time: shot ? 1.234 : clock, previewPath: previewPath() });
  input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function update(dt) {
  input.tick(dt);
  if (input.justPressed('h')) match.helpOpen = !match.helpOpen;
  if (input.justPressed('p')) match.paused = !match.paused;
  if (input.justPressed('m')) audio.setMuted(!audio.muted);
  if (input.justPressed('f')) match.fastForward = !match.fastForward;
  if (input.justPressed('r') && match.phase !== 'menu') {
    match.phase = 'menu';
    audio.hushSlide();
  }
  if (input.pressed.size > 0) audio.unlockAudio();
  if (match.messageTimer > 0) match.messageTimer -= dt;
  decayTrail(match, dt);

  switch (match.phase) {
    case 'menu': updateMenu(); break;
    case 'aim': updateAim(dt); break;
    case 'charge': updateCharge(dt); break;
    case 'aiThink': updateAi(match, dt); break;
    case 'slide': updateRunningStone(dt); break;
    case 'endScore':
      if (input.justPressed('enter') || input.justPressed('pointer')) {
        audio.knock();
        nextEnd(match);
      }
      break;
    case 'matchEnd':
      if (input.justPressed('enter') || input.justPressed('pointer')) {
        audio.knock();
        startMatch(match);
      }
      break;
    default: break;
  }
  steerCamera(dt);
}

function updateMenu() {
  if (input.justPressed('pointer')) {
    const { x, y } = input.mouse;
    for (const opt of MENU_LAYOUT.ends) {
      if (inside(x, y, opt)) { match.endsTotal = opt.value; audio.knock(); }
    }
    for (const opt of MENU_LAYOUT.difficulty) {
      if (inside(x, y, opt)) { match.difficulty = opt.value; audio.knock(); }
    }
    if (inside(x, y, MENU_LAYOUT.start)) {
      audio.knock();
      startMatch(match);
    }
  }
  if (input.justPressed('enter')) startMatch(match);
}

function inside(x, y, rect) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

function updateAim(dt) {
  if (input.mouse.moved > 0 && input.mouse.y > VIEW.hudH && input.mouse.y < VIEW.footY) {
    match.aimY = (input.mouse.y - VIEW.centreY) / match.camera.scale;
  }
  if (input.down('arrowup')) match.aimY -= dt * 1.4;
  if (input.down('arrowdown')) match.aimY += dt * 1.4;
  if (input.down('a')) match.spin -= dt * 1.6;
  if (input.down('d')) match.spin += dt * 1.6;
  if (input.wheel !== 0) match.spin += input.wheel * 0.12;
  clampAim(match);
  if (input.justPressed(' ') || input.justPressed('pointer')) {
    chargingWith = input.justPressed(' ') ? ' ' : 'pointer';
    match.phase = 'charge';
    match.weight = 0;
    match.chargeDir = 1;
  }
}

function updateCharge(dt) {
  match.weight += match.chargeDir * dt * 0.52;
  if (match.weight >= 1) { match.weight = 1; match.chargeDir = -1; }
  if (match.weight <= 0) { match.weight = 0; match.chargeDir = 1; }
  const released = chargingWith === ' '
    ? !input.down(' ')
    : !input.mouse.down;
  if (released) {
    chargingWith = null;
    audio.knock();
    playerDeliver(match);
  }
}

function updateRunningStone(dt) {
  const pace = TIME_SCALE * (match.fastForward ? 2.6 : 1);
  const wasPhase = match.phase;
  updateSlide(match, dt * pace, input.sweepEnergy, (a, b, impact) => audio.clack(impact));
  const stone = match.delivered;
  if (stone && stone.moving) {
    audio.slideSound(Math.hypot(stone.vx, stone.vy), match.sweep);
  } else {
    audio.hushSlide();
  }
  if (wasPhase === 'slide' && match.phase === 'endScore' && match.lastEndResult?.points) {
    audio.endBell(match.lastEndResult.points);
  }
  if (wasPhase === 'slide' && match.phase === 'matchEnd') audio.endBell(4);
}

// Broadcast camera: house view to aim, follow the running stone, settle
// back on the house as it arrives. Menu drifts slowly down the sheet.
function steerCamera(dt) {
  let targetX = 32.1;
  let targetScale = 86;
  if (match.phase === 'menu') {
    targetX = 27 + Math.sin(clock * 0.11) * 5.5;
    targetScale = 64;
  } else if (match.phase === 'slide' && match.delivered) {
    const stone = match.delivered;
    targetX = clamp(stone.x + 2.6, 9, 32.1);
    targetScale = stone.x > 27 ? 86 : 70;
  } else if (match.phase === 'endScore' || match.phase === 'matchEnd') {
    targetX = 32.4;
    targetScale = 90;
  }
  const ease = 1 - Math.exp(-dt * 2.6);
  match.camera.x += (targetX - match.camera.x) * ease;
  match.camera.scale += (targetScale - match.camera.scale) * ease;
}

// Club-night courtesy: the predicted line and resting ghost, simulated on
// the same physics. Higher levels call the shot without the dotted line.
function previewPath() {
  if (match.phase !== 'aim' && match.phase !== 'charge') return null;
  if (!DIFFICULTY[match.difficulty]?.preview) return null;
  const weight = match.phase === 'charge' ? match.weight : 0.4;
  const clones = match.stones.filter((s) => s.inPlay).map((s) => ({ ...s }));
  const ghost = makeStone(998, 'ember', SHEET.hackX + 0.4, 0);
  clones.push(ghost);
  launch(ghost, Math.atan2(match.aimY, SHEET.teeX),
    speedForStop(weightStopX(weight), SHEET.hackX + 0.4), match.spin);
  const path = [];
  const dt = 1 / 90;
  for (let t = 0; t < 30; t += dt) {
    const moving = stepStones(clones, dt, 0, ghost.id);
    if (Math.round(t / dt) % 6 === 0) path.push({ x: ghost.x, y: ghost.y });
    if (!moving) break;
  }
  path.push({ x: ghost.x, y: ghost.y });
  return path;
}

// ---- Screenshot staging: real match states, frozen at the good moment ----

function placeStone(id, team, x, y, angle = 0.4) {
  const stone = makeStone(id, team, x, y);
  stone.angle = angle;
  match.stones.push(stone);
  return stone;
}

function stageShot(name) {
  match.phase = 'menu';
  match.camera = { x: 30, scale: 66 };
  if (name === 'menu') return;

  if (name === 'cover') {
    // End 4, Ember up 3-2, Glacier has hammer. Marta's sixth stone is
    // running with both brooms down and a polished brush trail behind it,
    // drawing behind her guard toward Ember's shot stone on the button.
    match.end = 4;
    match.endsTotal = 6;
    match.hammer = 'glacier';
    match.scores = { ember: [0, 2, 1], glacier: [2, 0, 0] };
    match.thrown = { ember: 6, glacier: 6 };
    placeStone(1, 'ember', 31.15, -0.58, 0.7); // centre guard
    placeStone(2, 'glacier', 33.55, 1.18, 2.1);
    placeStone(3, 'ember', 34.42, 0.36, 1.2); // shot stone, top four-foot
    placeStone(4, 'glacier', 35.38, -0.64, 2.8);
    placeStone(5, 'ember', 35.95, 0.92, 0.2);
    placeStone(6, 'glacier', 36.02, -0.18, 1.9);
    placeStone(7, 'ember', 33.1, -1.32, 2.4);
    placeStone(8, 'glacier', 32.35, 0.66, 0.9);
    const running = placeStone(12, 'glacier', 30.55, 0.3, 1.1);
    running.vx = 2.05;
    running.vy = -0.06;
    running.spin = -0.7;
    running.moving = true;
    match.delivered = running;
    match.sweep = 0.9;
    match.phase = 'slide';
    match.message = 'Marta calls: draw behind the guard';
    match.messageTimer = 3;
    for (let i = 0; i <= 26; i++) {
      const t = i / 26;
      match.trail.push({
        x: 26.4 + t * 4.75,
        y: 0.62 - t * 0.32 + Math.sin(t * 9) * 0.05,
        life: 0.35 + t * 0.65,
      });
    }
    match.camera = { x: 32.35, scale: 84 };
  }

  if (name === 'aim') {
    // End 2 on club night: aiming around a guard at Marta's shot stone,
    // dotted preview line showing the curl, draw weight on the meter.
    match.end = 2;
    match.endsTotal = 6;
    match.difficulty = 'club';
    match.hammer = 'glacier';
    match.scores = { ember: [1], glacier: [0] };
    match.thrown = { ember: 3, glacier: 3 };
    placeStone(1, 'ember', 31.35, 0.52, 0.6); // guard
    placeStone(2, 'glacier', 34.58, -0.32, 2.2); // shot stone
    placeStone(3, 'ember', 35.6, 0.85, 1.4);
    placeStone(4, 'glacier', 33.7, -1.25, 2.9);
    placeStone(5, 'ember', 36.1, -0.7, 0.1);
    placeStone(6, 'glacier', 32.2, -0.85, 1.8);
    match.aimY = 0.78;
    match.spin = -0.72;
    match.weight = 0.41;
    match.phase = 'aim';
    match.message = 'End 2 — Glacier has the hammer';
    match.messageTimer = 3;
    match.camera = { x: 32.1, scale: 86 };
  }

  if (name === 'score') {
    // End 3 just scored: Ember counts two, gold rings on the counting
    // stones, hammer passing to Glacier for end 4.
    match.end = 3;
    match.endsTotal = 6;
    match.hammer = 'glacier';
    match.scores = { ember: [0, 2, 2], glacier: [1, 0, 0] };
    match.thrown = { ember: 8, glacier: 8 };
    placeStone(3, 'ember', 34.55, 0.28, 0.8);
    placeStone(9, 'ember', 35.15, -0.42, 2.0);
    placeStone(6, 'glacier', 35.75, 0.55, 1.1);
    placeStone(12, 'glacier', 33.85, -0.95, 2.7);
    placeStone(5, 'ember', 31.3, 0.45, 0.3);
    placeStone(14, 'glacier', 36.15, -0.3, 1.6);
    placeStone(7, 'ember', 34.1, 1.35, 2.3);
    match.lastEndResult = { team: 'ember', points: 2, counting: [3, 9] };
    match.phase = 'endScore';
    match.message = 'Ember scores 2';
    match.messageTimer = 4;
    match.camera = { x: 32.4, scale: 90 };
  }
}
