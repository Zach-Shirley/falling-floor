// Bots see the same floor you do: standing tiles, holes, and which tiles are about to go. Levels change how
// often they look, how often they pick a poor route, how readily they hop, and how often they freeze up
// when holes close in. Speed and rules never change.
import type { Game, Level, Top } from './game';
import { FLOORS, HOP_SPEED, HOP_TIME, MEND, THROW } from './game';

export const LEVELS: Record<Level, { look: number; noise: number; hop: number; ahead: number; freeze: number; charm: number }> = {
  easy: { charm: 0.3, look: 0.36, noise: 9, hop: 0.35, ahead: 8, freeze: 0.09 },
  normal: { charm: 2.5, look: 0.26, noise: 6, hop: 0.7, ahead: 12, freeze: 0.045 },
  hard: { charm: 5, look: 0.08, noise: 0.8, hop: 1, ahead: 45, freeze: 0 },
};
export interface Brain { l: (typeof LEVELS)[Level]; wait: number; goal: number; from: number; frozen: number; held: number }
export function makeBrain(level: Level, rng: () => number): Brain {
  const l = LEVELS[level];
  return { l: { ...l, noise: l.noise * (0.7 + rng() * 0.6), look: l.look * (0.8 + rng() * 0.4) }, wait: 0.1 + rng() * 0.3, goal: -1, from: -1, frozen: 0, held: 0 };
}

let stamp = new Int32Array(0), mark = 0; // reused, so thinking makes no garbage
const queue: number[] = [];
/** Standing tiles reachable from c, counted up to `cap`. Tiles already dropping don't count. */
export function room(game: Game, floor: number, c: number, cap: number): number {
  const { g } = game, q = queue;
  if (stamp.length < g.n) stamp = new Int32Array(g.n);
  mark++; stamp[c] = mark; q[0] = c;
  let len = 1;
  for (let i = 0; i < len && len < cap; i++) for (let k = 0; k < 6; k++) {
    const n = g.nbr[q[i] * 6 + k];
    if (n < 0 || stamp[n] === mark || !game.solid(floor, n) || game.heat[floor][n] > 0) continue;
    stamp[n] = mark; q[len++] = n;
  }
  return len;
}

export function think(game: Game, t: Top, dt: number) {
  const b = t.brain!, { g } = game;
  b.wait -= dt; b.frozen -= dt;
  if (t.held === 'feather' && t.fall >= 0 && t.fall < 0.03 && game.rng() < b.l.hop ** 2) { game.use(t); return; }
  if (t.fall >= 0) { // steer the drop toward the nearest standing tile below
    const f = t.floor + 1; t.dirX = t.dirY = 0; b.goal = -1;
    if (f >= FLOORS || game.solid(f, g.at(t.x, t.y))) return;
    let best = -1, bd = 9;
    for (let c = 0; c < g.n; c++) if (game.solid(f, c) && !game.heat[f][c]) { const d = Math.hypot(g.x[c] - t.x, g.y[c] - t.y); if (d < bd) { bd = d; best = c; } }
    if (best >= 0) aim(game, t, best);
    return;
  }
  if (t.hop > 0) return;
  if (b.frozen > 0) { t.dirX = t.dirY = 0; return; }
  const here = g.at(t.x, t.y);
  if (here < 0) return;
  const there = b.goal >= 0 && Math.hypot(g.x[b.goal] - t.x, g.y[b.goal] - t.y) < 0.45;
  const lost = b.goal < 0 || there || (here !== b.from && here !== b.goal) || !game.solid(t.floor, b.goal);
  if (b.wait > 0 && !(lost && b.wait < b.l.look * 0.6)) { if (b.goal >= 0 && !there) aim(game, t, b.goal); return; }
  b.wait = b.l.look * (0.8 + game.rng() * 0.4);
  if (!lost && game.heat[t.floor][here] > 0.2) { aim(game, t, b.goal); return; }

  let best = -1, score = -Infinity, ways = 0;
  for (let k = 0; k < 6; k++) {
    const n = g.nbr[here * 6 + k];
    if (!game.solid(t.floor, n)) continue;
    if (!game.heat[t.floor][n]) ways++;
    const s = rate(game, t, n);
    if (s > score) { score = s; best = n; }
  }
  if (ways < 4 && game.rng() < b.l.freeze) { b.frozen = 0.35 + game.rng() * 0.3; b.goal = -1; t.dirX = t.dirY = 0; return; }
  const trapped = best < 0 || room(game, t.floor, best, 6) < 4;
  if (t.held) {
    b.held += b.l.look;
    if (t.held === 'hammer') { if (b.held > 4 || game.tops.filter(o => o !== t && o.alive && o.fall < 0 && o.floor === t.floor && Math.hypot(o.x - t.x, o.y - t.y) < THROW * 0.6).length > 1) game.use(t); }
    else if (t.held === 'gold') { if (trapped || holes(game, t) > 14) game.use(t); }
    else if (trapped && t.hopWait > 0) game.use(t);
  } else b.held = 0;
  if (trapped && t.hopWait <= 0 && game.rng() < b.l.hop) {
    const far = HOP_SPEED * HOP_TIME; let hb = -1, hs = 5;
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6, c = g.at(t.x + Math.cos(a) * far, t.y + Math.sin(a) * far);
      if (c < 0 || !game.solid(t.floor, c) || game.heat[t.floor][c] > 0) continue;
      const s = room(game, t.floor, c, b.l.ahead) + game.rng() * b.l.noise;
      if (s > hs) { hs = s; hb = k; }
    }
    if (hb >= 0) { const a = (hb * Math.PI) / 6; t.dirX = Math.cos(a); t.dirY = Math.sin(a); b.goal = -1; game.hop(t); return; }
  }
  if (best < 0) { // nowhere left: at least drop onto something
    t.dirX = t.dirY = 0; b.goal = -1;
    if (t.floor + 1 < FLOORS && !game.solid(t.floor + 1, here)) for (let k = 0; k < 6; k++) { const n = g.nbr[here * 6 + k]; if (n >= 0 && game.solid(t.floor + 1, n)) { aim(game, t, n); break; } }
    return;
  }
  b.goal = best; b.from = here; aim(game, t, best);
}

function holes(game: Game, t: Top) {
  let n = 0;
  for (let c = 0; c < game.g.n; c++) if (!game.tiles[t.floor][c] && Math.hypot(game.g.x[c] - t.x, game.g.y[c] - t.y) < MEND) n++;
  return n;
}

function rate(game: Game, t: Top, n: number): number {
  const { g } = game, b = t.brain!, f = t.floor;
  let s = Math.min(b.l.ahead, room(game, f, n, b.l.ahead)) + game.rng() * b.l.noise;
  if (game.heat[f][n] > 0) s -= 14; // already dropping
  let open = 0; for (let k = 0; k < 6; k++) { const m = g.nbr[n * 6 + k]; if (m >= 0 && game.solid(f, m) && !game.heat[f][m]) open++; }
  s += open === 0 ? -8 : 0;
  s -= open * 0.35; // hug the holes: it wastes less floor
  const dx = g.x[n] - t.x, dy = g.y[n] - t.y, d = Math.hypot(dx, dy) || 1, v = Math.hypot(t.vx, t.vy);
  if (v > 1) s += ((dx * t.vx + dy * t.vy) / (d * v)) * 1.2;
  // a charm close by is worth a detour
  for (const q of game.charms) if (q.floor === f) { const far = Math.hypot(g.x[q.c] - g.x[n], g.y[q.c] - g.y[n]); if (far < 8) s += b.l.charm * (1 - far / 8) * 2; }
  if (g.ring[n] >= game.edge - 1) s -= 6; // the rim is going
  for (const o of game.tops) if (o !== t && o.alive && o.floor === f && Math.hypot(o.x - g.x[n], o.y - g.y[n]) < 1.6) s -= 2.5;
  return s;
}

function aim(game: Game, t: Top, c: number) {
  const dx = game.g.x[c] - t.x, dy = game.g.y[c] - t.y, d = Math.hypot(dx, dy);
  if (d < 0.05) { t.dirX = t.dirY = 0; return; }
  t.dirX = dx / d; t.dirY = dy / d;
}
