// Balance check: node scripts/sim (bundled with esbuild). Prints round lengths and how a normal-skill player fares.
import { Game, type Level } from '../src/game';
import { makeBrain } from '../src/bot';
for (const me of ['normal', 'hard'] as Level[]) for (const level of ['easy', 'normal', 'hard'] as Level[]) {
  const t0 = performance.now(), len: number[] = []; let wins = 0, sum = 0, N = 40, ticks = 0;
  for (let s = 1; s <= N; s++) {
    const g = new Game({ seed: s, level, player: { name: 'Y', hue: 0 } }); g.you!.brain = makeBrain(me, g.rng);
    while (!g.over && g.time < 200) { g.step(1 / 60); g.events.length = 0; ticks++; }
    if (g.you!.place === 1) wins++; sum += g.you!.place; len.push(Math.round(g.time));
  }
  console.log('player', me, 'vs', level, 'wins', wins, '/', N, 'mean place', (sum / N).toFixed(1), 'length', Math.min(...len), '-', Math.max(...len), 'mean', len.reduce((a, b) => a + b) / N, 'us/tick', ((performance.now() - t0) * 1000 / ticks).toFixed(0));
}
