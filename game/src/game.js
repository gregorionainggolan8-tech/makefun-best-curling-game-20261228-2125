// game.js — match state and the rules of an end: delivery order, hammer,
// free guard zone, hog line, scoring, extra ends. Rendering and input live
// elsewhere; this file only knows curling.

import { SHEET, inFreeGuardZone, scoreEnd } from './sheet.js';
import { makeStone, launch, stepStones, speedForStop, clamp } from './physics.js';
import { chooseShot } from './ai.js';

export const TEAMS = {
  ember: { name: 'Ember', skip: 'You', colour: '#e8862a', dark: '#9c5210' },
  glacier: { name: 'Glacier', skip: 'Marta Vane', colour: '#2a9db8', dark: '#17657a' },
};
export const STONES_PER_END = 8;
export const TIME_SCALE = 1.65; // club ice, played at a friendly pace

export function otherTeam(team) {
  return team === 'ember' ? 'glacier' : 'ember';
}

export function createMatch({ endsTotal = 6, difficulty = 'provincial' } = {}) {
  return {
    phase: 'menu', // menu | aim | charge | slide | aiThink | endScore | matchEnd
    endsTotal,
    difficulty,
    end: 1,
    hammer: 'ember', // the home skip takes hammer in the first end
    scores: { ember: [], glacier: [] },
    stones: [],
    thrown: { ember: 0, glacier: 0 },
    delivered: null,
    aimY: 0,
    spin: 0.7,
    weight: 0, // 0..1 charge, mapped to a stop point in weightStopX()
    chargeDir: 1,
    sweep: 0,
    aiSweep: 0,
    aiCall: '',
    message: '',
    messageTimer: 0,
    lastEndResult: null,
    guardSnapshot: [],
    trail: [], // polished-ice brush trail points {x, y, life}
    camera: { x: 32.2, scale: 88 },
    paused: false,
    fastForward: false,
    helpOpen: false,
    winner: null,
  };
}

export function totalScore(match, team) {
  return match.scores[team].reduce((a, b) => a + b, 0);
}

// The team without hammer throws first; hammer throws last.
export function teamToThrow(match) {
  const thrownTotal = match.thrown.ember + match.thrown.glacier;
  if (thrownTotal >= STONES_PER_END * 2) return null;
  const first = otherTeam(match.hammer);
  return thrownTotal % 2 === 0 ? first : match.hammer;
}

export function startMatch(match) {
  match.end = 1;
  match.hammer = 'ember';
  match.scores = { ember: [], glacier: [] };
  match.winner = null;
  startEnd(match);
}

export function startEnd(match) {
  match.stones = [];
  match.thrown = { ember: 0, glacier: 0 };
  match.delivered = null;
  match.trail = [];
  match.lastEndResult = null;
  match.message = `End ${match.end} — ${TEAMS[match.hammer].name} has the hammer`;
  match.messageTimer = 3.2;
  beginTurn(match);
}

function beginTurn(match) {
  const team = teamToThrow(match);
  if (!team) return finishEnd(match);
  match.weight = 0;
  match.chargeDir = 1;
  match.sweep = 0;
  if (team === 'ember') {
    match.phase = 'aim';
    match.aimY = 0;
  } else {
    match.phase = 'aiThink';
    match.aiTimer = 1.15;
    match.aiShot = null;
  }
}

// Charge weight 0..1 maps to where an untouched stone would stop: from
// short of the hog line to a full peel through the house.
export function weightStopX(weight) {
  return 25.5 + weight * 23.5;
}

export function deliver(match, angle, speed, spin) {
  const team = teamToThrow(match);
  const id = match.thrown.ember + match.thrown.glacier + 1;
  const stone = makeStone(id, team, SHEET.hackX + 0.4, 0);
  match.stones.push(stone);
  match.delivered = stone;
  match.thrown[team] += 1;
  // Free guard zone snapshot: opponent guards may not be removed by any of
  // the first four stones of the end.
  const thrownBefore = id - 1;
  match.guardSnapshot = thrownBefore < 4
    ? match.stones
      .filter((s) => s.team !== team && s.inPlay && inFreeGuardZone(s))
      .map((s) => ({ id: s.id, x: s.x, y: s.y }))
    : [];
  launch(stone, angle, speed, spin);
  match.phase = 'slide';
  match.sweep = 0;
  match.aiSweep = team === 'glacier' ? 0.4 : 0; // matches the AI's shot search
  return stone;
}

export function playerDeliver(match) {
  const angle = Math.atan2(match.aimY, SHEET.teeX);
  const speed = speedForStop(weightStopX(match.weight), SHEET.hackX + 0.4);
  return deliver(match, angle, speed, match.spin);
}

// Advance the sliding phase. playerSweep is the human's scrubbing effort;
// the AI sweeps its own stone, and the human may sweep Marta's stone only
// once it has crossed the tee line, as the rule allows.
export function updateSlide(match, dt, playerSweep, onHit) {
  const stone = match.delivered;
  let sweep = 0;
  if (stone && stone.team === 'ember') {
    sweep = playerSweep;
  } else if (stone && stone.x > SHEET.teeX && playerSweep > 0.15) {
    sweep = playerSweep; // sweeping the opponent's stone out the back
    match.message = 'Sweeping Marta\u2019s stone through!';
    match.messageTimer = 0.6;
  } else {
    sweep = match.aiSweep;
  }
  match.sweep = sweep;
  const steps = Math.max(1, Math.round(dt / (1 / 240)));
  const sub = dt / steps;
  let moving = false;
  for (let i = 0; i < steps; i++) {
    moving = stepStones(match.stones, sub, sweep, stone ? stone.id : -1, onHit) || moving;
  }
  if (sweep > 0.22 && stone && stone.moving) addTrailPoint(match, stone);
  decayTrail(match, dt);
  const stillMoving = match.stones.some((s) => s.inPlay && s.moving);
  if (!stillMoving && match.phase === 'slide') settleDelivery(match);
  return stillMoving;
}

function addTrailPoint(match, stone) {
  const last = match.trail[match.trail.length - 1];
  const x = stone.x + 0.55;
  const y = stone.y;
  if (!last || Math.hypot(x - last.x, y - last.y) > 0.16) {
    match.trail.push({ x, y, life: 1 });
    if (match.trail.length > 220) match.trail.shift();
  }
}

export function decayTrail(match, dt) {
  for (const p of match.trail) p.life -= dt / 7;
  match.trail = match.trail.filter((p) => p.life > 0);
}

// Everything has come to rest: apply the hog line and free guard zone,
// then hand over to the next thrower or score the end.
function settleDelivery(match) {
  const stone = match.delivered;
  match.sweep = 0;
  match.aiSweep = 0;
  if (stone && stone.inPlay && !stone.touched
      && stone.x - SHEET.stoneR < SHEET.farHogX) {
    stone.inPlay = false;
    match.message = 'Hogged — the stone never crossed the hog line';
    match.messageTimer = 2.6;
  }
  for (const guard of match.guardSnapshot) {
    const guarded = match.stones.find((s) => s.id === guard.id);
    if (guarded && !guarded.inPlay && stone && stone.inPlay) {
      guarded.inPlay = true;
      guarded.x = guard.x;
      guarded.y = guard.y;
      guarded.vx = 0;
      guarded.vy = 0;
      guarded.moving = false;
      stone.inPlay = false;
      match.message = 'Free guard zone — guard replaced, delivered stone removed';
      match.messageTimer = 3;
    }
  }
  match.delivered = null;
  if (teamToThrow(match)) beginTurn(match);
  else finishEnd(match);
}

function finishEnd(match) {
  const result = scoreEnd(match.stones);
  match.lastEndResult = result;
  match.scores.ember.push(result.team === 'ember' ? result.points : 0);
  match.scores.glacier.push(result.team === 'glacier' ? result.points : 0);
  if (result.team) {
    match.hammer = otherTeam(result.team);
    match.message = `${TEAMS[result.team].name} scores ${result.points}`;
  } else {
    match.message = `Blank end — hammer stays with ${TEAMS[match.hammer].name}`;
  }
  match.messageTimer = 4;
  const played = match.scores.ember.length;
  const tied = totalScore(match, 'ember') === totalScore(match, 'glacier');
  if (played >= match.endsTotal && !tied) {
    match.winner = totalScore(match, 'ember') > totalScore(match, 'glacier') ? 'ember' : 'glacier';
    match.phase = 'matchEnd';
  } else {
    if (played >= match.endsTotal && tied) match.endsTotal += 1; // extra end
    match.phase = 'endScore';
  }
}

export function nextEnd(match) {
  match.end += 1;
  startEnd(match);
}

// Marta reads the ice during aiThink, then delivers.
export function updateAi(match, dt, rng = Math.random) {
  if (match.phase !== 'aiThink') return;
  if (!match.aiShot) {
    const left = STONES_PER_END - match.thrown.glacier;
    match.aiShot = chooseShot(match.stones, 'glacier', left, match.hammer, match.difficulty, rng);
    match.aiCall = `Marta calls: ${match.aiShot.name}`;
  }
  match.aiTimer -= dt;
  if (match.aiTimer <= 0) {
    const shot = match.aiShot;
    match.aiShot = null;
    match.message = match.aiCall;
    match.messageTimer = 2.4;
    deliver(match, shot.angle, shot.speed, shot.spin);
  }
}

export function clampAim(match) {
  match.aimY = clamp(match.aimY, -2.6, 2.6);
  match.spin = clamp(match.spin, -1, 1);
}
