// input.js — mouse and keyboard, translated into curling intentions.
// Aim with the mouse, set the turn with A/D or the wheel, hold Space (or the
// mouse button) to build weight and release to deliver. While a stone runs,
// sweep by scrubbing the mouse side to side or alternating Left/Right.

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.mouse = { x: 640, y: 360, down: false, moved: 0 };
    this.keys = new Set();
    this.pressed = new Set(); // edge-triggered, cleared each frame
    this.wheel = 0;
    this.sweepEnergy = 0; // 0..1, fed by scrubbing, decays on its own
    this.lastScrubX = null;
    this.scrubDirection = 0;

    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerdown', (e) => {
      this.onMove(e);
      this.mouse.down = true;
      this.pressed.add('pointer');
    });
    window.addEventListener('pointerup', () => { this.mouse.down = false; });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheel += Math.sign(e.deltaY);
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      if (!this.keys.has(key)) this.pressed.add(key);
      this.keys.add(key);
      if ([' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(key)) e.preventDefault();
      if (key === 'arrowleft' || key === 'arrowright') this.feedSweepKey(key);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
  }

  onMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * this.canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * this.canvas.height;
    this.mouse.moved += Math.abs(x - this.mouse.x) + Math.abs(y - this.mouse.y);
    this.mouse.x = x;
    this.mouse.y = y;
    this.feedScrub(x);
  }

  // Sweeping is a scrub: fast side-to-side mouse motion that keeps changing
  // direction. One long drag in a single direction is not sweeping.
  feedScrub(x) {
    if (this.lastScrubX === null) {
      this.lastScrubX = x;
      return;
    }
    const dx = x - this.lastScrubX;
    if (Math.abs(dx) > 6) {
      const direction = Math.sign(dx);
      if (direction !== this.scrubDirection) {
        this.sweepEnergy = Math.min(1, this.sweepEnergy + 0.34);
        this.scrubDirection = direction;
      } else {
        this.sweepEnergy = Math.min(1, this.sweepEnergy + 0.05);
      }
      this.lastScrubX = x;
    }
  }

  feedSweepKey(key) {
    const direction = key === 'arrowleft' ? -1 : 1;
    if (direction !== this.scrubDirection) {
      this.sweepEnergy = Math.min(1, this.sweepEnergy + 0.3);
      this.scrubDirection = direction;
    }
  }

  // Per-frame upkeep: sweep energy fades unless the brooms keep working.
  tick(dt) {
    this.sweepEnergy = Math.max(0, this.sweepEnergy - dt * 1.15);
  }

  down(key) {
    return this.keys.has(key);
  }

  justPressed(key) {
    return this.pressed.has(key);
  }

  endFrame() {
    this.pressed.clear();
    this.wheel = 0;
    this.mouse.moved = 0;
  }
}
