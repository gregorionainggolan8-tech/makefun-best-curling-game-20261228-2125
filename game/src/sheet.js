// sheet.js — the curling sheet's true proportions, in metres.
// Coordinates: x runs hack -> far house (down the sheet), y runs across it,
// with y = 0 on the centre line. The far tee (button) sits at x = TEE_X.

export const SHEET = {
  width: 4.75, // side line to side line
  hackX: 0, // delivery hack
  nearTeeX: 1.83, // near house centre, behind the hack view
  nearHogX: 6.4, // near hog line (release must happen before it)
  farHogX: 28.35, // far hog line
  teeX: 34.75, // far tee / button centre
  backX: 36.58, // back line, 1.83 m behind the tee
  endX: 38.4, // padded end boards
  houseR: 1.83, // 12-foot ring radius
  eightR: 1.22, // 8-foot ring
  fourR: 0.61, // 4-foot ring
  buttonR: 0.15,
  stoneR: 0.145, // a granite stone is 29 cm across
};

// Free guard zone: between the far hog line and the tee line, outside the house.
export function inFreeGuardZone(stone) {
  if (stone.x <= SHEET.farHogX || stone.x >= SHEET.teeX) return false;
  return distanceToButton(stone) > SHEET.houseR + SHEET.stoneR;
}

export function distanceToButton(stone) {
  return Math.hypot(stone.x - SHEET.teeX, stone.y);
}

// A stone counts for scoring when any part of it touches the 12-foot ring.
export function inHouse(stone) {
  return distanceToButton(stone) <= SHEET.houseR + SHEET.stoneR;
}

// Out of play: over a side line, fully past the back line, or back over the
// near hog line. The far hog line is judged separately at rest (see game.js).
export function outOfPlay(stone) {
  if (Math.abs(stone.y) > SHEET.width / 2 + SHEET.stoneR) return true;
  if (stone.x - SHEET.stoneR > SHEET.backX) return true;
  if (stone.x + SHEET.stoneR < SHEET.nearHogX - 6.4) return true;
  return false;
}

// Score an end: the team owning the stone nearest the button scores one for
// every stone of theirs nearer than the opponents' best. Returns
// { team: 'ember' | 'glacier' | null, points, counting: [stoneIds] }.
export function scoreEnd(stones) {
  const live = stones
    .filter((s) => s.inPlay && inHouse(s))
    .map((s) => ({ stone: s, d: distanceToButton(s) }))
    .sort((a, b) => a.d - b.d);
  if (live.length === 0) return { team: null, points: 0, counting: [] };
  const winner = live[0].stone.team;
  const counting = [];
  for (const entry of live) {
    if (entry.stone.team !== winner) break;
    counting.push(entry.stone.id);
  }
  return { team: winner, points: counting.length, counting };
}

// Shot-weight names by where an untouched stone would come to rest, the way a
// skip calls them: guard, draw, firm, takeout, peel.
export function weightName(stopX) {
  if (stopX < SHEET.farHogX) return 'short';
  if (stopX < SHEET.teeX - SHEET.houseR) return 'guard';
  if (stopX < SHEET.teeX + 0.9) return 'draw';
  if (stopX < SHEET.backX + 1.2) return 'firm';
  if (stopX < SHEET.backX + 6) return 'takeout';
  return 'peel';
}
