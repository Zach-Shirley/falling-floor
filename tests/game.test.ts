import { describe, it, expect } from 'vitest';
import { Game, FLOORS, SOLID, GONE, PATCH, CRUMBLE, FALL, FLOAT, PATIENCE, type Charm, type Level } from '../src/game';
import { makeBrain } from '../src/bot';

const solo = () => { const g = new Game({ seed: 1, bots: 1, player: { name: 'You', hue: 0 } }); g.time = 0; g.tops[1].brain = null; g.tops[1].x = -9; g.tops[1].y = 0; const y = g.you!; y.x = y.y = 0; y.still = 0; return g; };
const run = (g: Game, s: number) => { for (let i = 0; i < Math.round(s * 60); i++) g.step(1 / 60); };
const mid = (g: Game) => g.g.at(0, 0);

describe('floor', () => {
  it('maps every tile centre back to its tile', () => { const { g } = new Game({ seed: 1 }); expect(g.n).toBe(331); for (let c = 0; c < g.n; c++) expect(g.at(g.x[c], g.y[c])).toBe(c); expect(g.at(99, 0)).toBe(-1); });
  it('nothing crumbles during the countdown', () => { const g = new Game({ seed: 1, player: { name: 'Y', hue: 0 } }); run(g, 2); expect(g.tiles[0].every(t => t === SOLID)).toBe(true); });
  it('a touched tile drops, taking whoever is on it down a floor', () => {
    const g = solo(), y = g.you!; run(g, CRUMBLE - 0.1); expect(g.tiles[0][mid(g)]).toBe(SOLID); expect(y.fall).toBe(-1);
    run(g, 0.2); expect(g.tiles[0][mid(g)]).toBe(GONE); expect(y.fall).toBeGreaterThanOrEqual(0);
    run(g, FALL); expect(y.floor).toBe(1); expect(y.fall).toBe(-1);
  });
});
describe('patching', () => {
  it('a dropped tile fills a hole on the floor below, once', () => {
    const g = solo(), c = g.g.at(5, 5); g.tiles[1][c] = GONE;
    g.touch(0, c); run(g, CRUMBLE + FALL + 0.1); expect(g.tiles[1][c]).toBe(PATCH);
    g.tiles[2][c] = GONE; g.touch(1, c); run(g, CRUMBLE + FALL + 0.1); expect(g.tiles[1][c]).toBe(GONE); expect(g.tiles[2][c]).toBe(GONE);
  });
  it('a dropped tile leaves standing tiles alone', () => { const g = solo(), c = g.g.at(5, 5); g.touch(0, c); run(g, 1.6); expect(g.tiles[1][c]).toBe(SOLID); expect(g.heat[1][c]).toBe(0); });
});
describe('tops', () => {
  it('hop over holes and have to wait before hopping again', () => {
    const g = solo(), y = g.you!; y.dirX = 1;
    g.tiles[0][g.g.at(Math.sqrt(3), 0)] = GONE;
    expect(g.hop(y)).toBe(true); expect(g.hop(y)).toBe(false); run(g, 0.5); expect(y.x).toBeGreaterThan(3); expect(y.fall).toBe(-1);
  });
  it('stay inside the rail', () => { const g = solo(), y = g.you!; for (let k = 0; k < 24; k++) { y.floor = 0; y.fall = -1; y.x = y.y = 0; for (let i = 0; i < 300; i++) { g.tiles[0].fill(SOLID); g.heat[0].fill(0); g.hot.length = 0; y.dirX = Math.cos(k); y.dirY = Math.sin(k); g.step(1 / 60); } expect(g.g.at(y.x, y.y)).toBeGreaterThanOrEqual(0); expect(y.floor).toBe(0); g.time = 0; } });
  it('falling past the last floor is out, and the other one wins', () => {
    const g = solo(), y = g.you!; y.floor = FLOORS - 1; run(g, CRUMBLE + FALL + 0.2);
    expect(y.alive).toBe(false); expect(y.place).toBe(2); expect(g.over).toBe(true); expect(g.tops[1].place).toBe(1);
    run(g, 10); expect(g.left).toBe(1); // the winner can't fall afterwards
  });
  it('going out in the same instant shares first place', () => {
    const g = solo(); for (const t of g.tops) { t.floor = FLOORS - 1; t.fall = 0.5; } run(g, 1);
    expect(g.tops.map(t => t.place)).toEqual([1, 1]); expect(g.over).toBe(true);
  });
});
describe('charms', () => {
  const give = (g: Game, kind: Charm) => { g.charms = [{ floor: 0, c: mid(g), kind }]; g.step(1 / 60); expect(g.you!.held).toBe(kind); expect(g.use(g.you!)).toBe(true); };
  it('the feather holds you over a hole without touching tiles, then lets you down', () => {
    const g = solo(), y = g.you!; give(g, 'feather'); expect(g.charms.some(q => q.c === mid(g))).toBe(false);
    g.tiles[0][mid(g)] = GONE; run(g, FLOAT - 0.2); expect(y.fall).toBe(-1); expect(y.floor).toBe(0); run(g, 0.4); expect(y.fall).toBeGreaterThanOrEqual(0);
  });
  it('the hammer cracks the floor under a rival, not under you, and running straight out saves them', () => {
    for (const runs of [false, true]) {
      const g = solo(), y = g.you!, o = g.tops[1]; o.x = 6 * Math.sqrt(3); o.y = 0; if (runs) { o.dirX = -1; o.vx = -5; y.y = 6; }
      g.charms = [{ floor: 0, c: g.g.at(y.x, y.y), kind: 'hammer' }]; g.step(1 / 60); g.use(y);
      expect(g.heat[0][g.g.at(5 * Math.sqrt(3), 0)]).toBeGreaterThan(0); expect(g.heat[0][g.g.at(y.x, y.y + 1.6)]).toBe(0);
      run(g, 0.75); expect(o.fall >= 0 || o.floor > 0).toBe(!runs);
    }
  });
  it('with nobody on your floor the hammer reaches rivals on another', () => {
    const g = solo(), o = g.tops[1]; o.floor = 2; o.x = o.y = 0; give(g, 'hammer');
    expect(g.heat[2][mid(g)]).toBeGreaterThan(0); expect(g.events.some(e => e.t === 'charm' && e.hit.includes(1))).toBe(true);
  });
  it('a feather catches you early in a fall, not late, and nothing else works in the air', () => {
    for (const late of [false, true]) {
      const g = solo(), y = g.you!; y.held = 'feather'; g.tiles[0][mid(g)] = GONE; run(g, late ? 0.6 : 0.2); expect(y.fall).toBeGreaterThan(0);
      expect(g.use(y)).toBe(!late); run(g, 0.12); expect(y.floor).toBe(0); expect(y.fall < 0).toBe(!late); if (!late) expect(y.float).toBeGreaterThan(2);
    }
    const g = solo(), y = g.you!; y.held = 'hammer'; y.fall = 0.1; expect(g.use(y)).toBe(false); expect(y.held).toBe('hammer');
  });
  it('picking up a second charm sets off the first', () => {
    const g = solo(), y = g.you!; y.held = 'feather'; g.charms = [{ floor: 0, c: mid(g), kind: 'gold' }]; g.step(1 / 60);
    expect(y.held).toBe('gold'); expect(y.float).toBeGreaterThan(0);
  });
  it('your first tile waits for you to move, but not for ever', () => {
    const idle = solo(); idle.you!.still = PATIENCE; run(idle, 3); expect(idle.you!.fall).toBe(-1); expect(idle.heat[0][mid(idle)]).toBe(0);
    run(idle, PATIENCE - 2.7); expect(idle.heat[0][mid(idle)]).toBeGreaterThan(0);
    const go = solo(); go.you!.still = PATIENCE; go.you!.dirX = 1; run(go, 0.1); expect(go.heat[0][mid(go)]).toBeGreaterThan(0);
  });
  it('gold makes the holes near you good as new', () => {
    const g = solo(), c = g.g.at(2 * Math.sqrt(3), 0), far = g.g.at(5 * Math.sqrt(3), 0); g.tiles[0][c] = g.tiles[0][far] = GONE; give(g, 'gold');
    expect(g.tiles[0][c]).toBe(SOLID); expect(g.tiles[0][far]).toBe(GONE);
  });
  it('a charm rides its tile down a floor', () => { const g = solo(), c = g.g.at(5, 5); g.charms = [{ floor: 0, c, kind: 'gold' }]; g.touch(0, c); run(g, CRUMBLE + 0.1); expect(g.charms.some(q => q.floor === 1 && q.c === c)).toBe(true); });
  it('new ones appear on untouched tiles, never right beside a player', () => {
    const g = solo(); run(g, 0.55); expect(g.charms.length).toBe(1); const q = g.charms[0];
    expect(g.solid(q.floor, q.c)).toBe(true); expect(Math.hypot(g.g.x[q.c] - g.you!.x, g.g.y[q.c] - g.you!.y)).toBeGreaterThan(3);
  });
});
describe('rounds', () => {
  for (const level of ['easy', 'normal', 'hard'] as Level[]) it(`${level}: always finish with one full set of places`, () => {
    const times: number[] = [];
    for (let s = 1; s <= 6; s++) { const g = new Game({ seed: s, level, bots: 10 }); while (!g.over && g.time < 200) { g.step(1 / 60); g.events.length = 0; } expect(g.over).toBe(true); expect(g.tops.every(t => t.place >= 1)).toBe(true); times.push(Math.round(g.time)); }
    console.log(level, 'round lengths', times.join());
  }, 60000);
  it('a normal-skill player does better against easy bots than hard ones', () => {
    const wins = (level: Level) => { let w = 0, sum = 0; for (let s = 1; s <= 24; s++) { const g = new Game({ seed: s, level, player: { name: 'Y', hue: 0 } }); g.you!.brain = makeBrain('normal', g.rng); while (!g.over && g.you!.alive && g.time < 200) { g.step(1 / 60); g.events.length = 0; } if (g.you!.place === 1) w++; sum += g.you!.place; } console.log(level, 'wins', w, '/24 mean place', (sum / 24).toFixed(1)); return sum; };
    const e = wins('easy'), n = wins('normal'), h = wins('hard'); expect(e).toBeLessThan(n); expect(n).toBeLessThan(h);
  }, 120000);
});
