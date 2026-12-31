// The rules, apart from drawing. A tower of hex floors; tiles drop after they're touched; last top spinning wins.
// The twist: a tile that drops lands on the floor below. If there's a hole there, it patches it (once).
import { makeGrid } from './grid';
import { think, type Brain, makeBrain } from './bot';

export const FLOORS = 4, RADIUS = 10, PLAYERS = 10;
export const SPEED = 5, HOP_SPEED = 8.6, HOP_TIME = 0.45, HOP_WAIT = 2.2; // a hop clears two tiles
export const CRUMBLE = 0.6, CRUMBLE_PATCH = 0.36; // seconds from first touch to dropping
export const FALL = 0.75; // seconds to drop one floor, for tops and tiles alike
export const EDGE_AT = 50, EDGE_EVERY = 3.2; // when the rims start to go, and the gap between rings
export const BODY = 0.5; // collision radius

// Charms sit on tiles. Whoever reaches one first carries it, bots included, and picks the moment to use it.
// You carry one: picking up another sets off the one you have.
export type Charm = 'feather' | 'hammer' | 'gold';
export const CHARMS: Charm[] = ['feather', 'hammer', 'gold'];
export const PATIENCE = 5; // your first tile waits this long for you to start moving
export const CATCH = 0.55, CATCH_TIME = 0.18; // a feather can still catch you this far into a fall, and how long it takes to lift you back
export const FLOAT = 3; // seconds the feather keeps you up
export const CHARM_AT = 0.5, CHARM_EVERY = 1.6, CHARMS_PER_FLOOR = 4; // the first one, and the gap between them
export const REACH = 1.9, THROW = 13, MEND = 4.6; // the hammer cracks tiles this near each of the 3 closest rivals within THROW; the mender's reach

export const GONE = 0, SOLID = 1, PATCH = 2;
export type Level = 'easy' | 'normal' | 'hard';

export interface Top {
  id: number; name: string; hue: number; you: boolean;
  x: number; y: number; vx: number; vy: number;
  dirX: number; dirY: number; // wanted direction, length 0..1
  floor: number; fall: number; // fall: -1 on a floor, else 0..1 on the way to the next
  held: Charm | null; rising: boolean; still: number; // charm carried; being lifted back by a feather; seconds your first tile will still wait
  float: number; // seconds of feather left: no weight, so tiles hold and holes don't matter
  hop: number; hopWait: number; // hop: seconds left in the air
  alive: boolean; place: number; outAt: number; dropped: number;
  brain: Brain | null;
}
export type Ev =
  | { t: 'drop'; floor: number; c: number } | { t: 'patch'; floor: number; c: number } | { t: 'smash'; floor: number; c: number }
  | { t: 'touch'; floor: number; c: number; id: number } | { t: 'slip'; id: number } | { t: 'land'; id: number; floor: number }
  | { t: 'hop'; id: number } | { t: 'bump'; id: number; other: number; power: number } | { t: 'out'; id: number; place: number } | { t: 'edge'; ring: number } | { t: 'over' }
  | { t: 'take'; id: number; kind: Charm; floor: number; c: number }
  | { t: 'charm'; id: number; kind: Charm; floor: number; c: number; hit: number[] };

export interface Options { seed?: number; level?: Level; bots?: number; names?: string[]; hues?: number[]; player?: { name: string; hue: number } | null }

export function rng32(a: number) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class Game {
  g = makeGrid(RADIUS);
  tiles: Uint8Array[] = [];
  heat: Float32Array[] = []; // seconds until the tile drops; 0 = untouched
  hot: { floor: number; c: number }[] = []; // the tiles with heat
  falling: { floor: number; c: number; t: number; weak: boolean }[] = [];
  tops: Top[] = [];
  charms: { floor: number; c: number; kind: Charm }[] = [];
  private charmIn = CHARM_AT; private charmBag: Charm[] = [];
  you: Top | null = null;
  time = -2.4; // counts up to 0: nobody moves and nothing crumbles yet
  over = false;
  edge = RADIUS + 1; // rings at or beyond this have been set crumbling
  events: Ev[] = [];
  rng: () => number;

  constructor(o: Options = {}) {
    this.rng = rng32(o.seed ?? (Math.random() * 2 ** 32) | 0);
    for (let f = 0; f < FLOORS; f++) { this.tiles.push(new Uint8Array(this.g.n).fill(SOLID)); this.heat.push(new Float32Array(this.g.n)); }
    const bots = o.bots ?? PLAYERS - 1, total = bots + (o.player ? 1 : 0), spin = this.rng() * 7;
    const add = (name: string, hue: number, you: boolean) => {
      const i = this.tops.length, a = spin + (i / total) * Math.PI * 2;
      const t: Top = { id: i, name, hue, you, x: Math.cos(a) * (RADIUS + 0.5), y: Math.sin(a) * (RADIUS + 0.5), vx: 0, vy: 0, dirX: 0, dirY: 0, floor: 0, fall: -1, held: null, rising: false, still: you ? PATIENCE : 0, float: 0, hop: 0, hopWait: 0, alive: true, place: 0, outAt: 0, dropped: 0, brain: you ? null : makeBrain(o.level ?? 'normal', this.rng) };
      this.tops.push(t); if (you) this.you = t;
    };
    if (o.player) add(o.player.name, o.player.hue, true);
    for (let i = 0; i < bots; i++) add(o.names?.[i] ?? `Bot ${i + 1}`, o.hues?.[i] ?? i * 37, false);
  }

  get left() { return this.tops.filter(t => t.alive).length; }
  get seconds() { return Math.max(0, this.time); }
  solid(floor: number, c: number) { return c >= 0 && floor < FLOORS && this.tiles[floor][c] !== GONE; }
  /** Living tops by who's highest, then the knocked-out ones, latest first. */
  board(): Top[] { return this.tops.slice().sort((a, b) => a.alive !== b.alive ? (a.alive ? -1 : 1) : a.alive ? a.floor + Math.max(0, a.fall) - b.floor - Math.max(0, b.fall) || a.id - b.id : a.place - b.place); }

  hop(t: Top): boolean {
    if (this.time < 0 || !t.alive || t.fall >= 0 || t.hop > 0 || t.hopWait > 0) return false;
    let dx = t.dirX, dy = t.dirY, d = Math.hypot(dx, dy);
    if (d < 0.1) { dx = t.vx; dy = t.vy; d = Math.hypot(dx, dy); }
    if (d < 0.1) return false;
    t.vx = (dx / d) * HOP_SPEED; t.vy = (dy / d) * HOP_SPEED;
    t.hop = HOP_TIME; t.hopWait = HOP_WAIT; t.still = 0;
    this.events.push({ t: 'hop', id: t.id });
    return true;
  }

  touch(floor: number, c: number, id = -1) {
    if (!this.solid(floor, c) || this.heat[floor][c] > 0) return;
    this.heat[floor][c] = this.tiles[floor][c] === PATCH ? CRUMBLE_PATCH : CRUMBLE;
    this.hot.push({ floor, c });
    if (id >= 0) { this.tops[id].dropped++; this.events.push({ t: 'touch', floor, c, id }); }
  }

  step(dt: number) {
    this.time += dt;
    if (this.time < 0) return;
    if (this.over) { // the winner is safe: only the last tiles finish dropping
      this.falling = this.falling.filter(q => (q.t += dt / FALL) < 1);
      return;
    }
    // Late in the round the rims go, ring by ring, so a round always ends.
    while (this.edge > 0 && this.time >= EDGE_AT + (RADIUS + 1 - this.edge) * EDGE_EVERY) {
      this.edge--;
      for (let c = 0; c < this.g.n; c++) if (this.g.ring[c] >= this.edge) for (let f = 0; f < FLOORS; f++) this.touch(f, c);
      this.events.push({ t: 'edge', ring: this.edge });
    }
    if ((this.charmIn -= dt) <= 0) { this.charmIn = CHARM_EVERY; this.placeCharm(); }
    for (let i = this.hot.length - 1; i >= 0; i--) {
      const { floor, c } = this.hot[i], heat = this.heat[floor], tiles = this.tiles[floor];
      if ((heat[c] -= dt) > 0) continue;
      heat[c] = 0; this.hot.splice(i, 1);
      this.falling.push({ floor, c, t: 0, weak: tiles[c] === PATCH });
      tiles[c] = GONE;
      // a charm on a dropping tile rides it down to the next floor
      const ch = this.charms.findIndex(q => q.floor === floor && q.c === c);
      if (ch >= 0) { const q = this.charms[ch]; if (floor + 1 < FLOORS && !this.charms.some(o => o.floor === floor + 1 && o.c === c)) q.floor++; else this.charms.splice(ch, 1); }
      this.events.push({ t: 'drop', floor, c });
    }
    for (let i = this.falling.length - 1; i >= 0; i--) {
      const q = this.falling[i]; q.t += dt / FALL;
      if (q.t < 1) continue;
      this.falling.splice(i, 1);
      const f = q.floor + 1;
      if (f >= FLOORS) continue;
      if (!q.weak && this.tiles[f][q.c] === GONE && this.g.ring[q.c] < this.edge) { this.tiles[f][q.c] = PATCH; this.heat[f][q.c] = 0; this.events.push({ t: 'patch', floor: f, c: q.c }); }
      else this.events.push({ t: 'smash', floor: f, c: q.c });
    }
    const out: Top[] = [];
    for (const t of this.tops) {
      if (!t.alive) continue;
      if (t.brain && !this.over) think(this, t, dt);
      this.move(t, dt);
      if (t.fall >= 1) {
        t.floor++; t.fall = -1;
        if (t.floor >= FLOORS) { out.push(t); continue; }
        const c = this.g.at(t.x, t.y);
        if (this.solid(t.floor, c)) { this.events.push({ t: 'land', id: t.id, floor: t.floor }); this.touch(t.floor, c, t.id); this.shove(t); }
        else t.fall = 0; // through another hole
      }
      if (t.fall < 0 && t.hop <= 0) this.grab(t);
      if (t.still > 0) t.still = Math.hypot(t.dirX, t.dirY) > 0.1 ? 0 : t.still - dt;
      if (t.fall < 0 && t.hop <= 0 && t.float <= 0 && t.still <= 0) {
        const c = this.g.at(t.x, t.y);
        if (this.solid(t.floor, c)) this.touch(t.floor, c, t.id);
        else { t.fall = 0; this.events.push({ t: 'slip', id: t.id }); }
      }
    }
    this.collide();
    if (out.length && !this.over) {
      const place = this.left - out.length + 1; // falling out in the same instant shares a place
      for (const t of out) { t.alive = false; t.place = place; t.outAt = this.time; this.events.push({ t: 'out', id: t.id, place }); }
    } else for (const t of out) { t.alive = false; }
    if (!this.over && this.left <= 1) {
      this.over = true;
      for (const t of this.tops) if (t.alive) { t.place = 1; t.outAt = this.time; t.fall = -1; t.floor = Math.min(t.floor, FLOORS - 1); }
      this.events.push({ t: 'over' });
    }
  }

  private placeCharm() {
    // on a floor people are on, on a tile nobody has touched, not under anyone's nose
    const floors = [...new Set(this.tops.filter(t => t.alive && t.fall < 0).map(t => t.floor))].filter(f => this.charms.filter(q => q.floor === f).length < CHARMS_PER_FLOOR);
    if (!floors.length) return;
    const f = floors[Math.floor(this.rng() * floors.length)], spots: number[] = [];
    for (let c = 0; c < this.g.n; c++) if (this.solid(f, c) && !this.heat[f][c] && this.g.ring[c] < Math.min(this.edge, RADIUS) - 1 && !this.tops.some(t => t.alive && t.floor === f && Math.hypot(t.x - this.g.x[c], t.y - this.g.y[c]) < 3.5) && !this.charms.some(q => q.floor === f && Math.hypot(this.g.x[q.c] - this.g.x[c], this.g.y[q.c] - this.g.y[c]) < 5)) spots.push(c);
    if (!spots.length) return;
    if (!this.charmBag.length) this.charmBag = CHARMS.slice().sort(() => this.rng() - 0.5);
    this.charms.push({ floor: f, c: spots[Math.floor(this.rng() * spots.length)], kind: this.charmBag.pop()! });
  }
  private grab(t: Top) {
    const { g } = this, i = this.charms.findIndex(q => q.floor === t.floor && Math.hypot(g.x[q.c] - t.x, g.y[q.c] - t.y) < 1);
    if (i < 0) return;
    const { kind, c } = this.charms[i]; this.charms.splice(i, 1);
    if (t.held) this.use(t);
    t.held = kind;
    this.events.push({ t: 'take', id: t.id, kind, floor: t.floor, c });
  }
  /** Set off the charm you carry. Only a feather works in mid-fall, and only early in it. */
  use(t: Top): boolean {
    const kind = t.held, { g } = this;
    if (!kind || !t.alive || this.time < 0 || this.over || t.rising || (t.fall >= 0 && (kind !== 'feather' || t.fall > CATCH))) return false;
    t.held = null; t.still = 0;
    const c = g.at(t.x, t.y), hit: number[] = [];
    if (kind === 'feather') { if (t.fall >= 0) t.rising = true; else t.float = FLOAT; }
    else if (kind === 'hammer') {
      const away = (o: Top) => Math.hypot(o.x - t.x, o.y - t.y);
      const all = this.tops.filter(o => o !== t && o.alive && o.fall < 0 && o.float <= 0), near = all.filter(o => o.floor === t.floor && away(o) < THROW);
      // nobody close on this floor: it reaches rivals on the others
      for (const o of (near.length ? near : all).sort((a, b) => away(a) - away(b)).slice(0, 3)) {
        hit.push(o.id);
        for (let k = 0; k < g.n; k++) if (Math.hypot(g.x[k] - o.x, g.y[k] - o.y) < REACH) this.touch(o.floor, k, -1);
      }
    }
    else for (let k = 0; k < g.n; k++) {
      const d = Math.hypot(g.x[k] - t.x, g.y[k] - t.y);
      if (d < MEND && g.ring[k] < this.edge && (this.tiles[t.floor][k] === GONE || this.heat[t.floor][k] > 0)) {
        this.tiles[t.floor][k] = SOLID; this.heat[t.floor][k] = 0; this.hot = this.hot.filter(h => h.floor !== t.floor || h.c !== k);
      }
    }
    this.events.push({ t: 'charm', id: t.id, kind, floor: t.floor, c, hit });
    return true;
  }

  private move(t: Top, dt: number) {
    t.float = t.fall >= 0 ? 0 : Math.max(0, t.float - dt);
    t.hopWait = Math.max(0, t.hopWait - dt);
    if (t.hop > 0) t.hop = Math.max(0, t.hop - dt);
    else {
      const grip = t.fall >= 0 ? 4 : 11, sp = t.fall >= 0 ? SPEED * 0.6 : SPEED, k = 1 - Math.exp(-grip * dt);
      t.vx += (t.dirX * sp - t.vx) * k; t.vy += (t.dirY * sp - t.vy) * k;
    }
    if (t.rising) { t.fall -= dt / CATCH_TIME; if (t.fall <= 0) { t.fall = -1; t.rising = false; t.float = FLOAT; } }
    else if (t.fall >= 0) t.fall += dt / FALL;
    t.x += t.vx * dt; t.y += t.vy * dt;
    // A rail runs round the tower: you slide along it.
    const lim = RADIUS * 1.5 + 0.42;
    for (let k = 0; k < 6; k++) {
      const a = Math.PI / 6 + (k * Math.PI) / 3, nx = Math.cos(a), ny = Math.sin(a), d = t.x * nx + t.y * ny - lim;
      if (d > 0) { t.x -= nx * d; t.y -= ny * d; const v = t.vx * nx + t.vy * ny; if (v > 0) { t.vx -= nx * v; t.vy -= ny * v; } }
    }
  }

  /** Landing next to someone knocks them back. */
  private shove(t: Top) {
    for (const o of this.tops) {
      if (o === t || !o.alive || o.floor !== t.floor || o.fall >= 0 || o.hop > 0 || o.float > 0) continue;
      const dx = o.x - t.x, dy = o.y - t.y, d = Math.hypot(dx, dy);
      if (d > 2.2) continue;
      const p = 7 * (1 - d / 3); o.vx += (dx / (d || 1)) * p; o.vy += (dy / (d || 1)) * p;
      this.events.push({ t: 'bump', id: t.id, other: o.id, power: p });
    }
  }

  private collide() {
    const ts = this.tops;
    for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) {
      const a = ts[i], b = ts[j];
      if (!a.alive || !b.alive || a.floor !== b.floor || a.fall >= 0 || b.fall >= 0 || a.hop > 0 || b.hop > 0 || a.float > 0 || b.float > 0) continue;
      let dx = b.x - a.x, dy = b.y - a.y; const d = Math.hypot(dx, dy);
      if (d >= BODY * 2) continue;
      if (d < 1e-6) { dx = 1; dy = 0; } else { dx /= d; dy /= d; }
      const push = (BODY * 2 - d) / 2; a.x -= dx * push; a.y -= dy * push; b.x += dx * push; b.y += dy * push;
      const rel = (a.vx - b.vx) * dx + (a.vy - b.vy) * dy;
      if (rel <= 0) continue;
      const imp = rel * 0.95; a.vx -= dx * imp; a.vy -= dy * imp; b.vx += dx * imp; b.vy += dy * imp;
      if (rel > 2) this.events.push({ t: 'bump', id: a.id, other: b.id, power: rel });
    }
  }
}
