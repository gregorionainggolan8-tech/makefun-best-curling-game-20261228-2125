// render.js — the rink from above: pebbled ice, painted house, pine boards
// and lanterns, granite stones with coloured handles, scrubbing brooms and
// their polished brush trail, plus the club scoreboard (end, hammer, score).

import { SHEET } from './sheet.js';
import { TEAMS, STONES_PER_END, totalScore, teamToThrow, weightStopX } from './game.js';
import { weightName } from './sheet.js';

export const VIEW = { w: 1280, h: 720, hudH: 92, footY: 648, centreY: 370 };

const INK = '#17352b';
const CREAM = '#f6ecd7';
const LANTERN = '#f2b25c';

// Deterministic hash so ice pebble and pine trees never shimmer between frames.
function hash(n) {
  let x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

export function worldToScreen(match, x, y) {
  const { camera } = match;
  return {
    x: VIEW.w / 2 + (x - camera.x) * camera.scale,
    y: VIEW.centreY + y * camera.scale,
  };
}

function visibleRange(match) {
  const half = VIEW.w / 2 / match.camera.scale;
  return { left: match.camera.x - half - 1, right: match.camera.x + half + 1 };
}

export function drawScene(ctx, match, view) {
  drawBackdrop(ctx, match);
  drawBoards(ctx, match);
  drawIce(ctx, match);
  drawLinesAndHouse(ctx, match);
  drawTrail(ctx, match);
  if (view.previewPath) drawPreview(ctx, match, view.previewPath);
  drawStones(ctx, match, view.time);
  if (match.phase === 'slide' && match.delivered && match.delivered.moving) {
    drawSweepers(ctx, match, view.time);
  }
  if (match.phase === 'aim' || match.phase === 'charge') drawAim(ctx, match, view.time);
  drawHud(ctx, match);
  if (match.phase === 'slide') drawHouseInset(ctx, match);
  if (match.phase === 'aim' || match.phase === 'charge') drawShotPanel(ctx, match);
  drawMessage(ctx, match);
  if (match.phase === 'menu') drawMenu(ctx, match, view.time);
  if (match.phase === 'endScore') drawEndScore(ctx, match);
  if (match.phase === 'matchEnd') drawMatchEnd(ctx, match);
  if (match.helpOpen) drawHelp(ctx);
  if (match.paused) drawPaused(ctx);
}

function drawBackdrop(ctx, match) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  grad.addColorStop(0, '#16382c');
  grad.addColorStop(0.5, '#102a21');
  grad.addColorStop(1, '#0b1f18');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Pine silhouettes behind both boards, world-anchored so they scroll past.
  const { left, right } = visibleRange(match);
  const scale = match.camera.scale;
  const iceHalf = (SHEET.width / 2) * scale;
  for (let wx = Math.floor(left / 1.7) * 1.7; wx < right; wx += 1.7) {
    const sx = worldToScreen(match, wx, 0).x;
    const hTop = 34 + hash(wx * 3.1) * 30;
    const hBot = 34 + hash(wx * 7.7) * 30;
    pineTree(ctx, sx, VIEW.centreY - iceHalf - 34, hTop, '#0d2a1f');
    pineTree(ctx, sx + 40, VIEW.centreY + iceHalf + 34, -hBot, '#0d2a1f');
  }
}

function pineTree(ctx, x, baseY, height, colour) {
  ctx.fillStyle = colour;
  const dir = Math.sign(height) || 1;
  const h = Math.abs(height);
  for (let tier = 0; tier < 3; tier++) {
    const w = (26 - tier * 6) * (h / 52);
    const y0 = baseY - dir * (tier * h * 0.26);
    const y1 = baseY - dir * (tier * h * 0.26 + h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y0);
    ctx.lineTo(x + w / 2, y0);
    ctx.lineTo(x, y1);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBoards(ctx, match) {
  const scale = match.camera.scale;
  const iceHalf = (SHEET.width / 2) * scale;
  const boardH = 36;
  for (const side of [-1, 1]) {
    const y = side < 0 ? VIEW.centreY - iceHalf - boardH : VIEW.centreY + iceHalf;
    ctx.fillStyle = '#5d4028';
    ctx.fillRect(0, y, VIEW.w, boardH);
    ctx.fillStyle = '#6e4c30';
    ctx.fillRect(0, y + (side < 0 ? boardH - 7 : 0), VIEW.w, 7);
    // Plank seams, anchored to the world.
    const { left, right } = visibleRange(match);
    ctx.strokeStyle = 'rgba(40,24,12,0.55)';
    ctx.lineWidth = 2;
    for (let wx = Math.floor(left / 1.2) * 1.2; wx < right; wx += 1.2) {
      const sx = worldToScreen(match, wx, 0).x;
      ctx.beginPath();
      ctx.moveTo(sx, y + 2);
      ctx.lineTo(sx, y + boardH - 2);
      ctx.stroke();
    }
    // Lanterns every four metres, warm against the dusk.
    for (let wx = Math.floor(left / 4) * 4; wx < right; wx += 4) {
      const sx = worldToScreen(match, wx + 2, 0).x;
      const ly = y + boardH / 2;
      const glow = ctx.createRadialGradient(sx, ly, 2, sx, ly, 30);
      glow.addColorStop(0, 'rgba(242,178,92,0.85)');
      glow.addColorStop(1, 'rgba(242,178,92,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sx, ly, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe3ae';
      ctx.beginPath();
      ctx.arc(sx, ly, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Painted club lettering along the boards.
    ctx.fillStyle = 'rgba(246,236,215,0.82)';
    ctx.font = '600 15px Georgia, serif';
    ctx.textAlign = 'center';
    const text = side < 0
      ? 'PEBBLE & PINE CURLING CLUB · EST. 1962'
      : 'MIND THE PEBBLE · HOT CIDER AT THE HACK · SWEEP HARD';
    for (let wx = Math.floor(left / 14) * 14; wx < right; wx += 14) {
      const sx = worldToScreen(match, wx + 7, 0).x;
      ctx.fillText(text, sx, y + boardH / 2 + 5);
    }
  }
}

function drawIce(ctx, match) {
  const scale = match.camera.scale;
  const iceHalf = (SHEET.width / 2) * scale;
  const top = VIEW.centreY - iceHalf;
  const grad = ctx.createLinearGradient(0, top, 0, top + iceHalf * 2);
  grad.addColorStop(0, '#cfe3ec');
  grad.addColorStop(0.5, '#e8f2f6');
  grad.addColorStop(1, '#c3d9e4');
  ctx.fillStyle = grad;
  ctx.fillRect(0, top, VIEW.w, iceHalf * 2);
  // Pebbled texture: deterministic speckle in world space.
  const { left, right } = visibleRange(match);
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let gx = Math.floor(left * 6); gx < right * 6; gx++) {
    for (let gy = -14; gy <= 14; gy++) {
      const jx = hash(gx * 31 + gy * 7) * 0.14;
      const jy = hash(gx * 13 + gy * 41) * 0.14;
      const p = worldToScreen(match, gx / 6 + jx, gy / 6 + jy);
      ctx.fillRect(p.x, p.y, 2, 2);
    }
  }
  ctx.fillStyle = 'rgba(120,160,180,0.09)';
  for (let gx = Math.floor(left * 3); gx < right * 3; gx++) {
    for (let gy = -7; gy <= 7; gy++) {
      const p = worldToScreen(match, gx / 3 + hash(gx + gy * 3) * 0.3, gy / 3);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 16, 4, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawLinesAndHouse(ctx, match) {
  const scale = match.camera.scale;
  const iceHalf = (SHEET.width / 2) * scale;
  const top = VIEW.centreY - iceHalf;
  const bottom = VIEW.centreY + iceHalf;
  const line = (wx, colour, width, dash = []) => {
    const sx = worldToScreen(match, wx, 0).x;
    if (sx < -20 || sx > VIEW.w + 20) return;
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(sx, top);
    ctx.lineTo(sx, bottom);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  drawHouse(ctx, match, SHEET.nearTeeX);
  drawHouse(ctx, match, SHEET.teeX);
  // Centre line and side lines.
  ctx.strokeStyle = 'rgba(31,111,120,0.35)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(0, VIEW.centreY);
  ctx.lineTo(VIEW.w, VIEW.centreY);
  ctx.stroke();
  ctx.setLineDash([]);
  line(SHEET.nearHogX, 'rgba(201,64,42,0.75)', 7);
  line(SHEET.farHogX, 'rgba(201,64,42,0.85)', 8);
  line(SHEET.teeX, 'rgba(23,53,43,0.5)', 2);
  line(SHEET.backX, 'rgba(23,53,43,0.55)', 3);
  ctx.strokeStyle = 'rgba(23,53,43,0.6)';
  ctx.lineWidth = 3;
  ctx.strokeRect(-4, top, VIEW.w + 8, iceHalf * 2);
  // Hog line label and the hack.
  const hog = worldToScreen(match, SHEET.farHogX, 0);
  if (hog.x > 0 && hog.x < VIEW.w) {
    ctx.fillStyle = 'rgba(160,44,26,0.9)';
    ctx.font = '700 13px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('HOG LINE', hog.x + 42, top + 18);
  }
  const hack = worldToScreen(match, SHEET.hackX, 0);
  if (hack.x > -40 && hack.x < VIEW.w) {
    ctx.fillStyle = '#33424a';
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(hack.x, VIEW.centreY + side * 0.22 * scale);
      ctx.rotate(side * 0.5);
      ctx.fillRect(-16, -4, 32, 8);
      ctx.restore();
    }
  }
  // Padded end boards behind the house.
  const end = worldToScreen(match, SHEET.endX, 0);
  if (end.x < VIEW.w + 60) {
    ctx.fillStyle = '#1f6f78';
    ctx.fillRect(end.x, top - 6, VIEW.w - end.x + 4, iceHalf * 2 + 12);
    ctx.fillStyle = 'rgba(246,236,215,0.85)';
    ctx.font = '700 16px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.save();
    ctx.translate(end.x + 26, VIEW.centreY + 128);
    ctx.rotate(Math.PI / 2);
    ctx.fillText('PEBBLE & PINE', 0, 0);
    ctx.restore();
  }
}

function drawHouse(ctx, match, teeX) {
  const c = worldToScreen(match, teeX, 0);
  const scale = match.camera.scale;
  const rings = [
    [SHEET.houseR, '#1f6f78'],
    [SHEET.eightR, '#f3ead2'],
    [SHEET.fourR, '#d9552c'],
    [SHEET.buttonR, '#f3ead2'],
  ];
  for (const [r, colour] of rings) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(23,53,43,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.fillStyle = '#17352b';
  ctx.beginPath();
  ctx.arc(c.x, c.y, 3.5, 0, Math.PI * 2);
  ctx.fill();
  if (teeX === SHEET.teeX && c.x > 0 && c.x < VIEW.w) {
    ctx.fillStyle = 'rgba(246,236,215,0.95)';
    ctx.font = '700 12px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('12 FT', c.x, c.y + SHEET.houseR * scale - 8);
    ctx.fillStyle = 'rgba(23,53,43,0.8)';
    ctx.fillText('BUTTON', c.x, c.y - SHEET.buttonR * scale - 8);
  }
}

// The polished brush trail: a fading ribbon where the brooms have worked.
function drawTrail(ctx, match) {
  const pts = match.trail;
  if (pts.length < 2) return;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 1; i < pts.length; i++) {
    const a = worldToScreen(match, pts[i - 1].x, pts[i - 1].y);
    const b = worldToScreen(match, pts[i].x, pts[i].y);
    const life = Math.min(pts[i - 1].life, pts[i].life);
    ctx.strokeStyle = `rgba(255,255,255,${0.42 * life})`;
    ctx.lineWidth = 0.52 * match.camera.scale;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.strokeStyle = `rgba(150,200,220,${0.35 * life})`;
    ctx.lineWidth = 0.3 * match.camera.scale;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
}

function drawPreview(ctx, match, path) {
  ctx.fillStyle = 'rgba(23,53,43,0.55)';
  for (let i = 0; i < path.length; i += 2) {
    const p = worldToScreen(match, path[i].x, path[i].y);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const rest = path[path.length - 1];
  if (rest) {
    const p = worldToScreen(match, rest.x, rest.y);
    ctx.strokeStyle = 'rgba(23,53,43,0.8)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, SHEET.stoneR * match.camera.scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawStones(ctx, match, time) {
  const counting = new Set(match.lastEndResult ? match.lastEndResult.counting : []);
  const sorted = [...match.stones].sort((a, b) => a.y - b.y);
  for (const stone of sorted) {
    if (!stone.inPlay) continue;
    drawStone(ctx, match, stone, counting.has(stone.id), time);
  }
}

function drawStone(ctx, match, stone, counting, time) {
  const p = worldToScreen(match, stone.x, stone.y);
  const r = SHEET.stoneR * match.camera.scale;
  if (p.x < -60 || p.x > VIEW.w + 60) return;
  // Shadow and running band.
  ctx.fillStyle = 'rgba(30,60,80,0.35)';
  ctx.beginPath();
  ctx.ellipse(p.x + 4, p.y + 6, r * 1.02, r * 0.92, 0, 0, Math.PI * 2);
  ctx.fill();
  const body = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, r * 0.15, p.x, p.y, r);
  body.addColorStop(0, '#e8eef0');
  body.addColorStop(0.55, '#9fb2ba');
  body.addColorStop(0.85, '#5d707a');
  body.addColorStop(1, '#42525b');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,34,40,0.7)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Granite speckle, fixed per stone.
  ctx.fillStyle = 'rgba(40,56,64,0.5)';
  for (let i = 0; i < 9; i++) {
    const a = hash(stone.id * 17 + i * 3) * Math.PI * 2;
    const d = hash(stone.id * 29 + i * 5) * r * 0.72;
    ctx.fillRect(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 2, 2);
  }
  // Handle: two posts and a grip in the team colour, turning with the stone.
  const team = TEAMS[stone.team];
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(stone.angle);
  ctx.fillStyle = team.dark;
  ctx.fillRect(-r * 0.52, -r * 0.16, r * 0.2, r * 0.32);
  ctx.fillRect(r * 0.32, -r * 0.16, r * 0.2, r * 0.32);
  const grip = ctx.createLinearGradient(0, -r * 0.3, 0, r * 0.3);
  grip.addColorStop(0, team.colour);
  grip.addColorStop(1, team.dark);
  ctx.fillStyle = grip;
  roundRect(ctx, -r * 0.62, -r * 0.3, r * 1.24, r * 0.6, r * 0.28);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,34,40,0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = `700 ${Math.max(9, r * 0.52)}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(((stone.id - 1) % 8) + 1), 0, 1);
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
  if (counting) {
    ctx.strokeStyle = `rgba(242,178,92,${0.75 + Math.sin(time * 4) * 0.25})`;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r + 6, 0, Math.PI * 2);
    ctx.stroke();
  }
}

// Two sweepers working ahead of the delivered stone, seen from above:
// broom heads scrubbing side to side, handles up to mittens and shoulders.
function drawSweepers(ctx, match, time) {
  const stone = match.delivered;
  const team = TEAMS[stone.team];
  const speed = Math.hypot(stone.vx, stone.vy) || 1;
  const ux = stone.vx / speed;
  const uy = stone.vy / speed;
  const effort = 0.25 + match.sweep * 0.75;
  for (const side of [-1, 1]) {
    const scrub = Math.sin(time * 15 + side * 1.7) * 0.17 * effort;
    const bx = stone.x + ux * 0.52 + -uy * (side * 0.3 + scrub);
    const by = stone.y + uy * 0.52 + ux * (side * 0.3 + scrub);
    const broom = worldToScreen(match, bx, by);
    const scale = match.camera.scale;
    // Sweeper body: shoulders and head trailing the broom.
    const bodyX = stone.x + ux * 1.25 + -uy * side * 0.52;
    const bodyY = stone.y + uy * 1.25 + ux * side * 0.52;
    const body = worldToScreen(match, bodyX, bodyY);
    ctx.strokeStyle = '#7a5a36';
    ctx.lineWidth = Math.max(3, scale * 0.045);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(broom.x, broom.y);
    ctx.lineTo(body.x, body.y);
    ctx.stroke();
    ctx.fillStyle = team.dark;
    ctx.beginPath();
    ctx.ellipse(body.x, body.y, scale * 0.21, scale * 0.15, Math.atan2(uy, ux), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e8c39a';
    ctx.beginPath();
    ctx.arc(body.x, body.y, scale * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = team.colour;
    ctx.beginPath();
    ctx.arc(body.x, body.y, scale * 0.105, Math.PI * 0.9, Math.PI * 1.9);
    ctx.fill();
    // Broom head with bristle stripes, angled across the stone's path.
    ctx.save();
    ctx.translate(broom.x, broom.y);
    ctx.rotate(Math.atan2(uy, ux) + Math.PI / 2 + scrub * 1.4);
    ctx.fillStyle = team.colour;
    roundRect(ctx, -scale * 0.24, -scale * 0.055, scale * 0.48, scale * 0.11, scale * 0.05);
    ctx.fill();
    ctx.strokeStyle = 'rgba(246,236,215,0.9)';
    ctx.lineWidth = 1.6;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(i * scale * 0.06, scale * 0.05);
      ctx.lineTo(i * scale * 0.06, scale * 0.11);
      ctx.stroke();
    }
    ctx.restore();
    if (match.sweep > 0.3) {
      ctx.strokeStyle = `rgba(255,255,255,${0.5 * match.sweep})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(broom.x, broom.y, scale * 0.3, time * 9 + side, time * 9 + side + 1.4);
      ctx.stroke();
    }
  }
}

function drawAim(ctx, match, time) {
  const target = worldToScreen(match, SHEET.teeX, match.aimY);
  const scale = match.camera.scale;
  // Dashed line of delivery from the left edge to the skip's broom.
  ctx.strokeStyle = 'rgba(23,53,43,0.45)';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.moveTo(0, VIEW.centreY + (target.y - VIEW.centreY) * 0.12);
  ctx.lineTo(target.x, target.y);
  ctx.stroke();
  ctx.setLineDash([]);
  // The skip's broom planted on the ice as the target.
  ctx.save();
  ctx.translate(target.x, target.y);
  ctx.strokeStyle = '#7a5a36';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(scale * 0.34, -scale * 0.5);
  ctx.stroke();
  ctx.fillStyle = TEAMS.ember.colour;
  roundRect(ctx, -scale * 0.24, -scale * 0.06, scale * 0.48, scale * 0.12, scale * 0.05);
  ctx.fill();
  ctx.strokeStyle = `rgba(232,134,42,${0.65 + Math.sin(time * 5) * 0.3})`;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, scale * 0.34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = INK;
  ctx.font = '600 14px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('your broom — aim here', target.x + scale * 0.42, target.y + 5);
}

// ---- HUD: the club scoreboard -------------------------------------------

function drawHud(ctx, match) {
  ctx.fillStyle = 'rgba(13,34,27,0.94)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.hudH);
  ctx.fillStyle = LANTERN;
  ctx.fillRect(0, VIEW.hudH - 3, VIEW.w, 3);
  ctx.textAlign = 'left';
  ctx.fillStyle = CREAM;
  ctx.font = '700 21px Georgia, serif';
  ctx.fillText('PEBBLE & PINE', 22, 34);
  ctx.font = '600 15px Georgia, serif';
  ctx.fillStyle = LANTERN;
  const endLabel = match.phase === 'menu'
    ? 'CURLING CLUB'
    : `END ${Math.min(match.end, match.endsTotal)} OF ${match.endsTotal}`;
  ctx.fillText(endLabel, 22, 60);
  ctx.fillStyle = 'rgba(246,236,215,0.75)';
  ctx.font = '13px Georgia, serif';
  ctx.fillText(match.difficulty === 'club' ? 'Club night' : match.difficulty === 'national' ? 'National' : 'Provincial', 22, 80);

  // Ends grid.
  const gridX = 330;
  const cellW = 34;
  ctx.font = '600 12px Georgia, serif';
  ctx.textAlign = 'center';
  for (let e = 0; e < match.endsTotal; e++) {
    ctx.fillStyle = e + 1 === match.end && match.phase !== 'menu' ? LANTERN : 'rgba(246,236,215,0.55)';
    ctx.fillText(String(e + 1), gridX + 92 + e * cellW + cellW / 2, 22);
  }
  ctx.fillStyle = 'rgba(246,236,215,0.55)';
  ctx.fillText('TOTAL', gridX + 116 + match.endsTotal * cellW, 22);
  const rows = ['ember', 'glacier'];
  rows.forEach((team, row) => {
    const y = 30 + row * 30;
    ctx.fillStyle = TEAMS[team].colour;
    roundRect(ctx, gridX, y, 14, 14, 3);
    ctx.fill();
    ctx.fillStyle = CREAM;
    ctx.font = '700 16px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(TEAMS[team].name.toUpperCase(), gridX + 20, y + 13);
    ctx.textAlign = 'center';
    ctx.font = '600 16px Georgia, serif';
    for (let e = 0; e < match.endsTotal; e++) {
      const played = e < match.scores[team].length;
      ctx.fillStyle = played ? CREAM : 'rgba(246,236,215,0.3)';
      ctx.fillText(played ? String(match.scores[team][e]) : '·', gridX + 92 + e * cellW + cellW / 2, y + 14);
    }
    const totalX = gridX + 100 + match.endsTotal * cellW;
    ctx.fillStyle = CREAM;
    ctx.font = '700 24px Georgia, serif';
    ctx.fillText(String(totalScore(match, team)), totalX + 16, y + 24);
    if (match.hammer === team && match.phase !== 'menu') {
      drawHammer(ctx, totalX + 58, y + 8);
      ctx.fillStyle = LANTERN;
      ctx.font = '700 11px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.fillText('HAMMER', totalX + 72, y + 12);
    }
  });

  // Whose stone, and how many are left in the end.
  const turn = teamToThrow(match);
  ctx.textAlign = 'right';
  ctx.fillStyle = CREAM;
  ctx.font = '700 16px Georgia, serif';
  let status = '';
  if (match.phase === 'aim' || match.phase === 'charge') status = 'EMBER TO THROW';
  else if (match.phase === 'aiThink') status = 'MARTA IS READING THE ICE…';
  else if (match.phase === 'slide') status = match.delivered && match.delivered.team === 'ember' ? 'SWEEP! SCRUB THE MOUSE' : 'GLACIER STONE RUNNING';
  else if (match.phase === 'endScore') status = 'END COMPLETE';
  else if (match.phase === 'matchEnd') status = 'MATCH COMPLETE';
  if (status) ctx.fillText(status, VIEW.w - 22, 34);
  if (turn && match.phase !== 'menu') {
    ctx.font = '13px Georgia, serif';
    ctx.fillStyle = 'rgba(246,236,215,0.8)';
    const shown = match.phase === 'slide' && match.delivered ? match.delivered.team : turn;
    const shownStone = match.phase === 'slide' && match.delivered
      ? match.thrown[shown]
      : match.thrown[shown] + 1;
    ctx.fillText(`stone ${shownStone} of ${STONES_PER_END} · ${TEAMS[shown].skip}`, VIEW.w - 22, 56);
    for (const team of rows) {
      const left = STONES_PER_END - match.thrown[team];
      for (let i = 0; i < STONES_PER_END; i++) {
        const x = VIEW.w - 30 - i * 17;
        const y = team === 'ember' ? 68 : 82;
        ctx.fillStyle = i < left ? TEAMS[team].colour : 'rgba(246,236,215,0.18)';
        ctx.beginPath();
        ctx.arc(x, y, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawHammer(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.6);
  ctx.fillStyle = '#8a6238';
  ctx.fillRect(-2, -2, 4, 17);
  ctx.fillStyle = '#c8d4da';
  roundRect(ctx, -8, -9, 16, 8, 2);
  ctx.fill();
  ctx.restore();
}

// Broadcast-style house inset while a stone runs down the sheet.
function drawHouseInset(ctx, match) {
  const box = { x: 1048, y: 104, w: 216, h: 216 };
  ctx.fillStyle = 'rgba(13,34,27,0.88)';
  roundRect(ctx, box.x, box.y, box.w, box.h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(242,178,92,0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = LANTERN;
  ctx.font = '700 12px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('HOUSE CAM', box.x + box.w / 2, box.y + 18);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2 + 8;
  const scale = 47;
  const rings = [
    [SHEET.houseR, '#1f6f78'], [SHEET.eightR, '#f3ead2'],
    [SHEET.fourR, '#d9552c'], [SHEET.buttonR, '#f3ead2'],
  ];
  for (const [r, colour] of rings) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const stone of match.stones) {
    if (!stone.inPlay) continue;
    const dx = (stone.x - SHEET.teeX) * scale;
    const dy = stone.y * scale;
    if (Math.abs(dx) > box.w / 2 - 12 || Math.abs(dy) > box.h / 2 - 26) continue;
    ctx.fillStyle = '#66787f';
    ctx.beginPath();
    ctx.arc(cx + dx, cy + dy, SHEET.stoneR * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = TEAMS[stone.team].colour;
    ctx.beginPath();
    ctx.arc(cx + dx, cy + dy, SHEET.stoneR * scale * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Bottom panel while aiming: weight meter with called-shot zones, turn, help.
function drawShotPanel(ctx, match) {
  ctx.fillStyle = 'rgba(13,34,27,0.94)';
  ctx.fillRect(0, VIEW.footY, VIEW.w, VIEW.h - VIEW.footY);
  ctx.fillStyle = LANTERN;
  ctx.fillRect(0, VIEW.footY, VIEW.w, 3);
  const barX = 300;
  const barW = 560;
  const barY = VIEW.footY + 30;
  ctx.fillStyle = CREAM;
  ctx.font = '700 14px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('WEIGHT', 196, barY + 5);
  // Zones by stop point: guard, draw, firm, takeout, peel.
  const zones = [
    [0.0, 0.19, '#3c5a50', ''], [0.19, 0.34, '#2a7d8c', 'GUARD'],
    [0.34, 0.47, '#3f9e6e', 'DRAW'], [0.47, 0.6, '#c9a13b', 'FIRM'],
    [0.6, 0.78, '#d9552c', 'TAKEOUT'], [0.78, 1.0, '#a02c1a', 'PEEL'],
  ];
  for (const [from, to, colour, label] of zones) {
    ctx.fillStyle = colour;
    ctx.fillRect(barX + from * barW, barY - 9, (to - from) * barW - 2, 18);
    if (label) {
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = '700 11px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, barX + ((from + to) / 2) * barW, barY + 4);
    }
  }
  const markerX = barX + match.weight * barW;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(markerX, barY - 16);
  ctx.lineTo(markerX - 7, barY - 26);
  ctx.lineTo(markerX + 7, barY - 26);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(markerX - 1.5, barY - 14, 3, 28);
  ctx.textAlign = 'left';
  ctx.fillStyle = CREAM;
  ctx.font = '600 15px Georgia, serif';
  const call = weightName(weightStopX(match.weight));
  ctx.fillText(match.phase === 'charge' ? `calling: ${call} weight — release!` : 'hold SPACE or mouse to build weight', barX, barY + 34);
  // Turn indicator.
  const turnX = 940;
  ctx.fillText('TURN', turnX, barY + 5);
  ctx.strokeStyle = TEAMS.ember.colour;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  const bend = match.spin;
  ctx.arc(turnX + 78, barY, 15, Math.PI * 0.15, Math.PI * (bend >= 0 ? 1.35 : -1.05), bend < 0);
  ctx.stroke();
  const tipAngle = Math.PI * (bend >= 0 ? 1.35 : -1.05);
  ctx.fillStyle = TEAMS.ember.colour;
  ctx.beginPath();
  ctx.arc(turnX + 78 + Math.cos(tipAngle) * 15, barY + Math.sin(tipAngle) * 15, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = CREAM;
  ctx.font = '600 14px Georgia, serif';
  ctx.fillText(bend === 0 ? 'straight' : bend > 0 ? 'bends down' : 'bends up', turnX + 104, barY + 5);
  ctx.font = '12px Georgia, serif';
  ctx.fillStyle = 'rgba(246,236,215,0.7)';
  ctx.fillText('mouse aim · A/D turn · wheel fine turn', 22, barY + 34);
}

function drawMessage(ctx, match) {
  if (!match.message || match.messageTimer <= 0 || match.phase === 'menu') return;
  ctx.font = '700 21px Georgia, serif';
  const w = ctx.measureText(match.message).width + 44;
  const x = (VIEW.w - w) / 2;
  const y = VIEW.footY - 52;
  ctx.fillStyle = 'rgba(13,34,27,0.88)';
  roundRect(ctx, x, y, w, 38, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(242,178,92,0.7)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = CREAM;
  ctx.textAlign = 'center';
  ctx.fillText(match.message, VIEW.w / 2, y + 26);
}

// ---- Overlays ------------------------------------------------------------

export const MENU_LAYOUT = {
  ends: [4, 6, 8].map((n, i) => ({ value: n, x: 470 + i * 120, y: 356, w: 96, h: 44 })),
  difficulty: ['club', 'provincial', 'national'].map((d, i) => ({ value: d, x: 350 + i * 200, y: 438, w: 180, h: 44 })),
  start: { x: 490, y: 516, w: 300, h: 58 },
};

function drawMenu(ctx, match, time) {
  ctx.fillStyle = 'rgba(8,22,17,0.62)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const panel = { x: 290, y: 118, w: 700, h: 486 };
  ctx.fillStyle = 'rgba(16,42,34,0.97)';
  roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 18);
  ctx.fill();
  ctx.strokeStyle = LANTERN;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = LANTERN;
  ctx.font = '600 15px Georgia, serif';
  ctx.fillText('· EST. 1962 · LAKESIDE ICE ·', VIEW.w / 2, panel.y + 44);
  ctx.fillStyle = CREAM;
  ctx.font = '700 52px Georgia, serif';
  ctx.fillText('Pebble & Pine', VIEW.w / 2, panel.y + 102);
  ctx.font = 'italic 600 24px Georgia, serif';
  ctx.fillStyle = 'rgba(246,236,215,0.85)';
  ctx.fillText('Curling Club — Ember vs Marta\u2019s Glacier', VIEW.w / 2, panel.y + 140);
  ctx.font = '16px Georgia, serif';
  ctx.fillStyle = 'rgba(246,236,215,0.75)';
  ctx.fillText('Draw to the button, guard your counters, take out hers.', VIEW.w / 2, panel.y + 172);
  ctx.fillText('Last stone wins ends; the hammer decides matches.', VIEW.w / 2, panel.y + 196);

  ctx.fillStyle = CREAM;
  ctx.font = '700 15px Georgia, serif';
  ctx.fillText('ENDS', VIEW.w / 2, 344);
  for (const opt of MENU_LAYOUT.ends) {
    menuButton(ctx, opt, String(opt.value), match.endsTotal === opt.value);
  }
  ctx.fillText('MARTA, THE GLACIER SKIP', VIEW.w / 2, 426);
  const labels = { club: 'Club night', provincial: 'Provincial', national: 'National' };
  for (const opt of MENU_LAYOUT.difficulty) {
    menuButton(ctx, opt, labels[opt.value], match.difficulty === opt.value);
  }
  const s = MENU_LAYOUT.start;
  ctx.fillStyle = TEAMS.ember.colour;
  roundRect(ctx, s.x, s.y, s.w, s.h, 12);
  ctx.fill();
  ctx.fillStyle = '#fff7ea';
  ctx.font = '700 24px Georgia, serif';
  ctx.fillText('TAKE THE ICE', VIEW.w / 2, s.y + 38);
  ctx.font = '13px Georgia, serif';
  ctx.fillStyle = 'rgba(246,236,215,0.65)';
  const pulse = 0.55 + Math.sin(time * 3) * 0.2;
  ctx.globalAlpha = pulse + 0.35;
  ctx.fillText('mouse aim · hold to charge weight · scrub to sweep · H for help', VIEW.w / 2, panel.y + panel.h - 16);
  ctx.globalAlpha = 1;
}

function menuButton(ctx, rect, label, selected) {
  ctx.fillStyle = selected ? LANTERN : 'rgba(246,236,215,0.12)';
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
  ctx.fill();
  if (selected) {
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.fillStyle = selected ? INK : CREAM;
  ctx.font = '700 17px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 6);
}

function drawEndScore(ctx, match) {
  const panel = { x: 36, y: 408, w: 430, h: 216 };
  ctx.fillStyle = 'rgba(13,34,27,0.94)';
  roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 14);
  ctx.fill();
  ctx.strokeStyle = LANTERN;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = LANTERN;
  ctx.font = '700 14px Georgia, serif';
  ctx.fillText(`END ${match.end} COMPLETE`, panel.x + 24, panel.y + 36);
  ctx.fillStyle = CREAM;
  ctx.font = '700 30px Georgia, serif';
  ctx.fillText(match.message || 'End complete', panel.x + 24, panel.y + 76);
  ctx.font = '600 18px Georgia, serif';
  ctx.fillText(
    `Ember ${totalScore(match, 'ember')} — ${totalScore(match, 'glacier')} Glacier`,
    panel.x + 24, panel.y + 112,
  );
  ctx.font = '15px Georgia, serif';
  ctx.fillStyle = 'rgba(246,236,215,0.8)';
  ctx.fillText(`Gold-ringed stones counted. Hammer: ${TEAMS[match.hammer].name}.`, panel.x + 24, panel.y + 142);
  ctx.fillStyle = TEAMS.ember.colour;
  roundRect(ctx, panel.x + 24, panel.y + 158, 250, 42, 10);
  ctx.fill();
  ctx.fillStyle = '#fff7ea';
  ctx.font = '700 17px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`NEXT END  →`, panel.x + 149, panel.y + 185);
}

function drawMatchEnd(ctx, match) {
  ctx.fillStyle = 'rgba(8,22,17,0.55)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const panel = { x: 340, y: 170, w: 600, h: 360 };
  ctx.fillStyle = 'rgba(16,42,34,0.97)';
  roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 18);
  ctx.fill();
  ctx.strokeStyle = LANTERN;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = LANTERN;
  ctx.font = '700 15px Georgia, serif';
  ctx.fillText('FINAL SCORE', VIEW.w / 2, panel.y + 48);
  ctx.fillStyle = CREAM;
  ctx.font = '700 44px Georgia, serif';
  const winner = TEAMS[match.winner];
  ctx.fillText(`${winner.name} takes the match`, VIEW.w / 2, panel.y + 102);
  ctx.font = '700 64px Georgia, serif';
  ctx.fillText(`${totalScore(match, 'ember')} — ${totalScore(match, 'glacier')}`, VIEW.w / 2, panel.y + 182);
  ctx.font = 'italic 17px Georgia, serif';
  ctx.fillStyle = 'rgba(246,236,215,0.85)';
  ctx.fillText(
    match.winner === 'ember'
      ? 'Marta shakes your hand. The cider is on the club.'
      : 'Marta nods at the house. Rematch, skip?',
    VIEW.w / 2, panel.y + 224,
  );
  ctx.fillStyle = TEAMS.ember.colour;
  roundRect(ctx, VIEW.w / 2 - 150, panel.y + 258, 300, 54, 12);
  ctx.fill();
  ctx.fillStyle = '#fff7ea';
  ctx.font = '700 21px Georgia, serif';
  ctx.fillText('PLAY AGAIN', VIEW.w / 2, panel.y + 293);
}

function drawHelp(ctx) {
  ctx.fillStyle = 'rgba(8,22,17,0.72)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const panel = { x: 330, y: 120, w: 620, h: 470 };
  ctx.fillStyle = 'rgba(16,42,34,0.98)';
  roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 16);
  ctx.fill();
  ctx.strokeStyle = LANTERN;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = CREAM;
  ctx.font = '700 28px Georgia, serif';
  ctx.fillText('How to curl at Pebble & Pine', panel.x + 36, panel.y + 52);
  const lines = [
    'Aim — move the mouse; your broom is the target on the ice.',
    'Turn — A / D (or wheel) sets how much the stone bends.',
    'Weight — hold SPACE or the mouse, release to deliver.',
    'Sweep — scrub the mouse side to side (or alternate ← →).',
    '        Sweeping carries the stone farther and straighter.',
    '        You may sweep Marta\u2019s stone once it crosses the tee.',
    '',
    'Scoring — nearest the button counts; one point per stone',
    '          closer than her best. Blank ends keep the hammer.',
    'Guards — opponent guards cannot be removed by the first',
    '          four stones (free guard zone). Hogged stones go.',
    '',
    'F fast-forward · P pause · M mute · R restart · H help',
  ];
  ctx.font = '16px Georgia, serif';
  lines.forEach((line, i) => {
    ctx.fillStyle = line.startsWith(' ') ? 'rgba(246,236,215,0.75)' : CREAM;
    ctx.fillText(line, panel.x + 36, panel.y + 96 + i * 27);
  });
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(8,22,17,0.5)';
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  ctx.fillStyle = CREAM;
  ctx.font = '700 40px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('Paused — P to resume', VIEW.w / 2, VIEW.h / 2);
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
