// Balance check (bundle with esbuild, run with node). Two stand-in players of fixed skill, so bot changes don't move the yardstick.
import { Game, type Level } from '../src/game';
import { LEVELS, makeBrain } from '../src/bot';
const PEOPLE = { newcomer: { look: 0.34, noise: 8, hop: 0.4, ahead: 8, freeze: 0 }, regular: { look: 0.26, noise: 6, hop: 0.7, ahead: 12, freeze: 0 } };
const N = +(process.argv[2] ?? 100), over = JSON.parse(process.argv[3] ?? '{}');
for (const k in over) Object.assign(LEVELS[k as Level], over[k]);
for (const [who, l] of Object.entries(PEOPLE)) for (const level of (process.argv[3] ? Object.keys(over) : ['easy', 'normal', 'hard']) as Level[]) {
  let wins = 0, top3 = 0, sum = 0; const len: number[] = [];
  for (let s = 1; s <= N; s++) {
    const g = new Game({ seed: s, level, player: { name: 'Y', hue: 0 } });
    g.you!.brain = makeBrain('normal', g.rng); g.you!.brain.l = { ...l };
    while (!g.over && g.time < 200) { g.step(1 / 60); g.events.length = 0; }
    const p = g.you!.place; sum += p; if (p === 1) wins++; if (p <= 3) top3++; len.push(g.time);
  }
  len.sort((a, b) => a - b);
  console.log(who, 'vs', level, `wins ${Math.round(100 * wins / N)}% top3 ${Math.round(100 * top3 / N)}% mean place ${(sum / N).toFixed(1)} round ${len[0].toFixed(0)}-${len[N - 1].toFixed(0)}s, middle ${len[N >> 1].toFixed(0)}s`);
}
