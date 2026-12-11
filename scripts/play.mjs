// Plays real rounds through the page's own input (touch at phone size, keyboard on desktop) and saves screenshots.
// node scripts/play.mjs <url> <folder for screenshots>; needs Playwright (PLAYWRIGHT = a folder that has it installed).
import { createRequire } from 'node:module';
const { chromium } = createRequire((process.env.PLAYWRIGHT || process.cwd()) + '/package.json')('playwright');
const [url, dir, only] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--mute-audio'] });
for (const [name, width, height, touch] of [['phone', 375, 812, true], ['desk', 1366, 768, false], ['land', 812, 375, true]]) {
  if (only && only !== name) continue;
  const cx = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch }), p = await cx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(String(e))); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  const shot = n => p.screenshot({ path: `${dir}/${name}-${n}.png` });
  await p.goto(url); await p.waitForTimeout(1500); await shot('1menu');
  const menu = await p.evaluate(() => { const c = document.querySelector('#menu .card').getBoundingClientRect(); return [Math.round(c.top), Math.round(c.bottom), innerHeight, document.documentElement.scrollWidth]; });
  touch ? await p.tap('#play') : await p.click('#play');
  await p.waitForTimeout(1200); await shot('2count');
  await p.evaluate(() => { window.__n = 0; const f = () => { __n++; requestAnimationFrame(f); }; f(); window.__t = performance.now(); });
  const cdp = touch ? await cx.newCDPSession(p) : null, ox = 110, oy = height - 130;
  if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ox, y: oy }] });
  let held = [], mids = 0, st;
  const push = async a => {
    if (cdp) return cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: ox + Math.cos(a) * 45, y: oy + Math.sin(a) * 45 }] });
    const c = Math.cos(a), s = Math.sin(a), want = [c > 0.38 && 'ArrowRight', c < -0.38 && 'ArrowLeft', s > 0.38 && 'ArrowDown', s < -0.38 && 'ArrowUp'].filter(Boolean);
    for (const k of held) if (!want.includes(k)) await p.keyboard.up(k);
    for (const k of want) if (!held.includes(k)) await p.keyboard.down(k);
    held = want;
  };
  for (let i = 0; i < 900; i++) {
    // Look ahead along 16 directions and take the one with the longest run of standing tiles.
    st = await p.evaluate(() => {
      const G = __ff.game, y = G.you, g = G.g, f = y.floor; let best = 0, top = -1;
      for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8; let n = 0; for (let d = 1; d < 9; d += 0.8) { const c = g.at(y.x + Math.cos(a) * d, y.y + Math.sin(a) * d); if (!G.solid(f, c) || G.heat[f][c] > 0) break; n++; } n += (Math.cos(a) * y.vx + Math.sin(a) * y.vy) * 0.25 + Math.random(); if (n > top) { top = n; best = a; } }
      return { s: __ff.state, a: best, top, t: G.time, floor: f, left: G.left, place: y.place, hop: y.hopWait };
    });
    if (st.s !== 'play') break;
    await push(st.a);
    if (st.top < 2.2 && st.hop === 0 && st.t > 0) { if (cdp) { await p.evaluate(() => document.getElementById('hop').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))); } else await p.keyboard.press('Space'); }
    if (st.t > 3.4 + mids * 6 && mids < 5) await shot('3mid' + mids++);
    await p.waitForTimeout(90);
  }
  const fps = await p.evaluate(() => Math.round(__n / ((performance.now() - __t) / 1000)));
  if (cdp) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  for (const k of held) await p.keyboard.up(k);
  await p.waitForTimeout(1900); await shot('4over');
  const over = await p.evaluate(() => [document.getElementById('o-title').textContent, document.getElementById('o-why').textContent, document.getElementById('o-time').textContent]);
  let watched = '-';
  if (await p.isVisible('#watch')) { await p.click('#watch'); for (let i = 0; i < 80 && !(await p.evaluate(() => __ff.game.over)); i++) await p.waitForTimeout(1000); watched = await p.evaluate(() => [__ff.game.over, Math.round(__ff.game.time), __ff.game.tops.map(t => t.place).sort((a, b) => a - b).join()].join(' ')); await shot('5watch'); await p.click('#again2'); } else await p.click('#again');
  await p.waitForTimeout(500);
  const again = await p.evaluate(() => [__ff.state, __ff.game.time < 0, __ff.game.left]);
  await p.click('#pause'); await p.waitForTimeout(300); await shot('6pause');
  const a = await p.evaluate(() => __ff.game.time); await p.waitForTimeout(400); const b = await p.evaluate(() => __ff.game.time);
  await p.click('#resume'); await p.waitForTimeout(200); await p.click('#mute'); await p.reload(); await p.waitForTimeout(500);
  const saved = await p.evaluate(() => [localStorage.getItem('falling-floor.v1')]);
  console.log(name, 'menu', menu.join(), JSON.stringify(st), over.join(' | '), 'fps', fps, 'watched', watched, 'again', again.join(), 'pause holds', a === b, saved[0], 'errors', errs.join());
  await cx.close();
}
await browser.close();
