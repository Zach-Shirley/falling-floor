// Bots see the same floor you do: standing tiles, holes, and which tiles are about to go. Levels change how
// often they look, how often they pick a poor route, and how readily they hop. Speed and rules never change.
import type { Game, Level, Top } from './game';
import { FLOORS, HOP_SPEED, HOP_TIME } from './game';

export const LEVELS: Record<Level, { look: number; noise: number; hop: number; ahead: number }> = {
  easy: { look: 0.36, noise: 9, hop: 0.35, ahead: 8 },
  normal: { look: 0.26, noise: 6, hop: 0.7, ahead: 12 },
  hard: { look: 0.08, noise: 0.8, hop: 1, ahead: 45 },
};
export interface Brain { l: (typeof LEVELS)[Level]; wait: number; goal: number; from: number; nerve: number }
export function makeBrain(level: Level, rng: () => number): Brain {
  const l = LEVELS[level];
  return { l: { ...l, noise: l.noise * (0.7 + rng() * 0.6), look: l.look * (0.8 + rng() * 0.4) }, wait: 0.1 + rng() * 0.3, goal: -1, from: -1, nerve: rng() };
}

/** Standing tiles reachable from c, counted up to `cap`. Tiles already dropping don't count. */
export function room(game: Game, floor: number, c: number, cap: number): number {
  const { g } = game, seen = new Set([c]), q = [c];
  for (let i = 0; i < q.length && q.length < cap; i++) for (let k = 0; k < 6; k++) {
    const n = g.nbr[q[i] * 6 + k];
    if (n < 0 || seen.has(n) || !game.solid(floor, n) || game.heat[floor][n] > 0) continue;
    seen.add(n); q.push(n);
  }
  return q.length;
}

export function think(game: Game, t: Top, dt: number) {
  const b = t.brain!, { g } = game;
  b.wait -= dt;
  if (t.fall >= 0) { // steer the drop toward the nearest standing tile below
    const f = t.floor + 1; t.dirX = t.dirY = 0; b.goal = -1;
    if (f >= FLOORS || game.solid(f, g.at(t.x, t.y))) return;
    let best = -1, bd = 9;
    for (let c = 0; c < g.n; c++) if (game.solid(f, c) && !game.heat[f][c]) { const d = Math.hypot(g.x[c] - t.x, g.y[c] - t.y); if (d < bd) { bd = d; best = c; } }
    if (best >= 0) aim(game, t, best);
    return;
  }
  if (t.hop > 0) return;
  const here = g.at(t.x, t.y);
  if (here < 0) return;
  const there = b.goal >= 0 && Math.hypot(g.x[b.goal] - t.x, g.y[b.goal] - t.y) < 0.45;
  const lost = b.goal < 0 || there || (here !== b.from && here !== b.goal) || !game.solid(t.floor, b.goal);
  if (b.wait > 0 && !(lost && b.wait < b.l.look * 0.6)) { if (b.goal >= 0 && !there) aim(game, t, b.goal); return; }
  b.wait = b.l.look * (0.8 + game.rng() * 0.4);
  if (!lost && game.heat[t.floor][here] > 0.2) { aim(game, t, b.goal); return; }

  let best = -1, score = -Infinity;
  for (let k = 0; k < 6; k++) {
    const n = g.nbr[here * 6 + k];
    if (!game.solid(t.floor, n)) continue;
    const s = rate(game, t, n);
    if (s > score) { score = s; best = n; }
  }
  const trapped = best < 0 || room(game, t.floor, best, 6) < 4;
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

function rate(game: Game, t: Top, n: number): number {
  const { g } = game, b = t.brain!, f = t.floor;
  let s = Math.min(b.l.ahead, room(game, f, n, b.l.ahead)) + game.rng() * b.l.noise;
  if (game.heat[f][n] > 0) s -= 14; // already dropping
  let open = 0; for (let k = 0; k < 6; k++) { const m = g.nbr[n * 6 + k]; if (m >= 0 && game.solid(f, m) && !game.heat[f][m]) open++; }
  s += open === 0 ? -8 : 0;
  s -= open * 0.35; // hug the holes: it wastes less floor
  const dx = g.x[n] - t.x, dy = g.y[n] - t.y, d = Math.hypot(dx, dy) || 1, v = Math.hypot(t.vx, t.vy);
  if (v > 1) s += ((dx * t.vx + dy * t.vy) / (d * v)) * 1.2;
  if (g.ring[n] >= game.edge - 1) s -= 6; // the rim is going
  for (const o of game.tops) if (o !== t && o.alive && o.floor === f && Math.hypot(o.x - g.x[n], o.y - g.y[n]) < 1.6) s -= 2.5;
  return s;
}

function aim(game: Game, t: Top, c: number) {
  const dx = game.g.x[c] - t.x, dy = game.g.y[c] - t.y, d = Math.hypot(dx, dy);
  if (d < 0.05) { t.dirX = t.dirY = 0; return; }
  t.dirX = dx / d; t.dirY = dy / d;
}
