// ai.js — Marta, the Glacier skip. She reads the house, calls a shot the way
// a skip does (draw, guard, takeout, freeze, raise), then solves the delivery
// by simulating candidate lines on the same physics the live game runs.
// Difficulty is her execution error, not a different brain.

import { SHEET, distanceToButton, inHouse, scoreEnd } from './sheet.js';
import { speedForStop, simulateDelivery, clamp } from './physics.js';

export const DIFFICULTY = {
  club: { label: 'Club night', angleErr: 0.0042, weightErr: 0.055, preview: true },
  provincial: { label: 'Provincial', angleErr: 0.0024, weightErr: 0.032, preview: false },
  national: { label: 'National', angleErr: 0.0012, weightErr: 0.017, preview: false },
};

// How good a resting position is for `team`: points on the board dominate,
// then shot-stone quality, guards in front of counters, and stones buried
// where a takeout cannot reach cleanly.
export function evaluatePosition(stones, team) {
  const foe = team === 'ember' ? 'glacier' : 'ember';
  const scored = scoreEnd(stones);
  let value = 0;
  if (scored.team === team) value += scored.points * 10;
  if (scored.team === foe) value -= scored.points * 10;
  const live = stones.filter((s) => s.inPlay);
  for (const s of live) {
    const d = distanceToButton(s);
    const sign = s.team === team ? 1 : -1;
    if (inHouse(s)) value += sign * Math.max(0, 2.2 - d) * 1.6;
    // A centre guard in front of the house is worth real money.
    if (s.x > SHEET.farHogX && s.x < SHEET.teeX - SHEET.houseR && Math.abs(s.y) < 0.9) {
      value += sign * 1.1;
    }
    // Stones behind the tee are hard to remove without giving up the roll.
    if (inHouse(s) && s.x > SHEET.teeX + 0.3) value += sign * 0.5;
  }
  return value;
}

// Candidate deliveries for a called shot: aim points and stop weights a skip
// would actually call, each with both turns. The simulator picks the best.
function candidates(stones, team, stonesLeft, hammerTeam) {
  const foe = team === 'ember' ? 'glacier' : 'ember';
  const live = stones.filter((s) => s.inPlay);
  const foeInHouse = live
    .filter((s) => s.team === foe && inHouse(s))
    .sort((a, b) => distanceToButton(a) - distanceToButton(b));
  const mineInHouse = live.filter((s) => s.team === team && inHouse(s));
  const scored = scoreEnd(stones);
  const lastStone = stonesLeft === 1;
  const calls = [];

  const drawTo = (x, y, name) => calls.push({ name, aimX: x, aimY: y, stopX: x + 0.15, kind: 'draw' });

  // Draws: button, four-foot edges, behind a guard, back of the house.
  drawTo(SHEET.teeX, 0, 'draw to the button');
  drawTo(SHEET.teeX + 0.55, 0.45, 'draw back four-foot');
  drawTo(SHEET.teeX + 0.55, -0.45, 'draw back four-foot');
  drawTo(SHEET.teeX - 0.5, 0.75, 'draw top eight');
  drawTo(SHEET.teeX - 0.5, -0.75, 'draw top eight');
  for (const g of live.filter((s) => s.x > SHEET.farHogX && s.x < SHEET.teeX - 1.2)) {
    drawTo(Math.min(SHEET.teeX + 0.8, g.x + 3.4), g.y, 'draw behind the guard');
  }
  // Guards: centre and corner, protecting counters or the button.
  if (!lastStone || scored.team !== foe) {
    calls.push({ name: 'centre guard', aimX: SHEET.teeX - 3.1, aimY: 0, stopX: SHEET.teeX - 3.1, kind: 'guard' });
    calls.push({ name: 'corner guard', aimX: SHEET.teeX - 2.7, aimY: 1.25, stopX: SHEET.teeX - 2.7, kind: 'guard' });
    calls.push({ name: 'corner guard', aimX: SHEET.teeX - 2.7, aimY: -1.25, stopX: SHEET.teeX - 2.7, kind: 'guard' });
  }
  // Takeouts and freezes on the opponent's best stones.
  for (const target of foeInHouse.slice(0, 3)) {
    calls.push({
      name: 'takeout', aimX: target.x, aimY: target.y,
      stopX: SHEET.backX + 5.5, kind: 'takeout', targetId: target.id,
    });
    calls.push({
      name: 'hit and roll', aimX: target.x, aimY: target.y + 0.1,
      stopX: SHEET.backX + 3.2, kind: 'takeout', targetId: target.id,
    });
    calls.push({
      name: 'freeze', aimX: target.x - SHEET.stoneR * 2, aimY: target.y,
      stopX: target.x - SHEET.stoneR * 2 + 0.1, kind: 'draw',
    });
  }
  // Raise one of ours that sits in front of the house.
  for (const mine of live.filter((s) => s.team === team && s.x > SHEET.farHogX && s.x < SHEET.teeX - 0.6)) {
    calls.push({
      name: 'raise', aimX: mine.x, aimY: mine.y,
      stopX: SHEET.teeX + 2.6, kind: 'takeout', targetId: mine.id,
    });
  }
  // With hammer and last stone, a blank can be worth more than one point:
  // peel the house clean and keep the hammer.
  if (lastStone && hammerTeam === team && scored.team === team && scored.points === 1
      && foeInHouse.length > 0) {
    calls.push({
      name: 'peel for the blank', aimX: foeInHouse[0].x, aimY: foeInHouse[0].y,
      stopX: SHEET.backX + 8, kind: 'takeout', targetId: foeInHouse[0].id,
    });
  }
  if (mineInHouse.length === 0 && foeInHouse.length === 0 && stonesLeft > 4) {
    calls.push({ name: 'centre guard', aimX: SHEET.teeX - 3.4, aimY: 0.2, stopX: SHEET.teeX - 3.4, kind: 'guard' });
  }
  return calls;
}

// Solve one call: search aim offsets and both turns through the simulator,
// keep the delivery whose resting position evaluates best. Aim is corrected
// for curl by trying broom positions either side of the target.
function solveCall(stones, team, call) {
  let best = null;
  const baseSpeed = speedForStop(call.stopX);
  for (const spin of [0.85, -0.85, 0.45, -0.45]) {
    for (const aimOffset of [-1.5, -1.0, -0.55, 0, 0.55, 1.0, 1.5]) {
      for (const weightScale of [0.97, 1.0, 1.03]) {
        const angle = Math.atan2(call.aimY + aimOffset * Math.sign(spin || 1), call.aimX);
        const speed = baseSpeed * weightScale;
        const ghost = { id: 999, team, x: SHEET.hackX, y: 0, inPlay: true };
        const result = simulateDelivery(stones, ghost, angle, speed, spin, 0.4);
        let value = evaluatePosition(result.stones, team);
        // Prefer the called shot landing near its aim point, all else equal.
        const miss = Math.hypot(result.shot.x - call.aimX, result.shot.y - call.aimY);
        if (call.kind !== 'takeout') value -= Math.min(miss, 3) * 0.35;
        if (!best || value > best.value) {
          best = { angle, speed, spin, value, name: call.name, kind: call.kind };
        }
      }
    }
  }
  return best;
}

// Marta's full decision for one stone, with execution error by difficulty.
// rng is injectable so tests and screenshot staging stay deterministic.
export function chooseShot(stones, team, stonesLeft, hammerTeam, difficulty, rng = Math.random) {
  const calls = candidates(stones, team, stonesLeft, hammerTeam);
  let best = null;
  for (const call of calls) {
    const solved = solveCall(stones, team, call);
    if (!best || solved.value > best.value) best = solved;
  }
  const err = DIFFICULTY[difficulty] ?? DIFFICULTY.provincial;
  const gauss = () => (rng() + rng() + rng() - 1.5) / 1.5;
  return {
    name: best.name,
    kind: best.kind,
    angle: best.angle + gauss() * err.angleErr,
    speed: best.speed * (1 + gauss() * err.weightErr),
    spin: clamp(best.spin, -1, 1),
  };
}
