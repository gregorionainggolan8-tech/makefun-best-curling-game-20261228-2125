// physics.js — how a granite stone slides, curls, sweeps and collides.
// One integrator serves the live game, the AI skip's shot search and the
// aim preview, so what is predicted is what the ice does.

import { SHEET, outOfPlay } from './sheet.js';

export const ICE = {
  friction: 0.145, // m/s^2 of pebble drag on a fresh sheet
  curl: 0.04, // lateral pull of a full turn: a draw bends about 1.3 m
  sweepFriction: 0.91, // sweeping melts the pebble: drag multiplier
  sweepCurl: 0.45, // a swept stone also holds its line straighter
  restitution: 0.94, // granite on granite is nearly elastic
  restSpeed: 0.012, // below this a stone is called stopped
};

// Release speed whose untouched stone stops at stopX (constant drag).
export function speedForStop(stopX, fromX = SHEET.hackX) {
  return Math.sqrt(2 * ICE.friction * Math.max(0, stopX - fromX));
}

// Where an untouched stone released at speed v would stop.
export function stopForSpeed(v, fromX = SHEET.hackX) {
  return fromX + (v * v) / (2 * ICE.friction);
}

export function makeStone(id, team, x, y) {
  return {
    id, team, x, y,
    vx: 0, vy: 0,
    spin: 0, // -1..1, sign is the turn, magnitude the rotation rate
    angle: 0, // handle orientation, for drawing
    inPlay: true,
    moving: false,
    touched: false, // has this delivery struck another stone?
  };
}

export function launch(stone, angle, speed, spin) {
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  stone.spin = spin;
  stone.moving = true;
  stone.touched = false;
}

// Advance every stone by dt seconds. sweep is 0..1 (how hard the brooms are
// working the delivered stone's path); onHit(a, b, impact) reports collisions
// for sound. Returns true while anything still moves.
export function stepStones(stones, dt, sweep = 0, deliveredId = -1, onHit = null) {
  let anyMoving = false;
  for (const s of stones) {
    if (!s.inPlay || !s.moving) continue;
    const speed = Math.hypot(s.vx, s.vy);
    if (speed <= ICE.restSpeed) {
      s.vx = 0; s.vy = 0; s.moving = false;
      continue;
    }
    anyMoving = true;
    const swept = s.id === deliveredId ? sweep : 0;
    const drag = ICE.friction * (1 - swept * (1 - ICE.sweepFriction));
    // Curl: the turning stone grips and bends toward its rotation, hardest
    // in the last slow metres — exactly when sweeping can hold it straight.
    const curlPull = ICE.curl * s.spin * (1 - swept * (1 - ICE.sweepCurl))
      * Math.min(1, 0.55 / Math.max(speed, 0.22));
    const ux = s.vx / speed;
    const uy = s.vy / speed;
    s.vx += (-ux * drag - uy * curlPull) * dt;
    s.vy += (-uy * drag + ux * curlPull) * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.angle += s.spin * dt * 1.9;
    if (outOfPlay(s)) {
      s.inPlay = false;
      s.moving = false;
      s.vx = 0; s.vy = 0;
    }
  }
  collide(stones, onHit);
  return anyMoving;
}

// Equal-mass elastic collisions with a whisper of spin transfer.
function collide(stones, onHit) {
  const diameter = SHEET.stoneR * 2;
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (!a.inPlay) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (!b.inPlay) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist2 = dx * dx + dy * dy;
      if (dist2 >= diameter * diameter || dist2 === 0) continue;
      const dist = Math.sqrt(dist2);
      const nx = dx / dist;
      const ny = dy / dist;
      // Separate the overlap so stones never fuse.
      const push = (diameter - dist) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (rel <= 0) continue;
      const impulse = (rel * (1 + ICE.restitution)) / 2;
      a.vx -= impulse * nx; a.vy -= impulse * ny;
      b.vx += impulse * nx; b.vy += impulse * ny;
      a.moving = Math.hypot(a.vx, a.vy) > ICE.restSpeed;
      b.moving = Math.hypot(b.vx, b.vy) > ICE.restSpeed;
      a.touched = true;
      b.touched = true;
      // A struck stone picks up a little of the striker's turn.
      b.spin = clamp(b.spin + a.spin * 0.18, -1, 1);
      if (onHit) onHit(a, b, rel);
    }
  }
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Simulate a delivery on a cloned stone set until everything rests.
// Used by the AI and the club-level aim preview; never touches live stones.
export function simulateDelivery(stones, delivered, angle, speed, spin, sweep = 0) {
  const clones = stones.map((s) => ({ ...s }));
  const shot = { ...delivered };
  clones.push(shot);
  launch(shot, angle, speed, spin);
  const dt = 1 / 120;
  for (let t = 0; t < 40; t += dt) {
    if (!stepStones(clones, dt, sweep, shot.id)) break;
  }
  return { stones: clones, shot };
}
