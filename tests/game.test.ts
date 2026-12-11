import { describe, it, expect } from 'vitest';
import { Game, FLOORS, SOLID, GONE, PATCH, CRUMBLE, FALL, type Level } from '../src/game';
import { makeBrain } from '../src/bot';

const solo = () => { const g = new Game({ seed: 1, bots: 1, player: { name: 'You', hue: 0 } }); g.time = 0; g.tops[1].brain = null; g.tops[1].x = -9; g.tops[1].y = 0; const y = g.you!; y.x = y.y = 0; return g; };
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
