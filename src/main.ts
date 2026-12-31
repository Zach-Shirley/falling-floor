import './style.css';
import { CATCH, Game, FLOORS, PLAYERS, type Charm, type Level, type Top } from './game';
import { View } from './render';
import * as audio from './audio';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const KEY = 'falling-floor.v1';
const save = { level: 'easy' as Level, // new players start on Easy; anyone who has played keeps their own level
  hue: 350, music: true, sfx: true, rounds: 0, wins: { easy: 0, normal: 0, hard: 0 }, streak: 0, best: 0, seen: 0 };
try {
  const s = JSON.parse(localStorage.getItem(KEY) || '{}');
  Object.assign(save, s, { wins: { ...save.wins, ...(s.wins || {}) } });
  if (!['easy', 'normal', 'hard'].includes(save.level)) save.level = 'easy';
} catch { /* fresh start */ }
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* private mode */ } };

const NAMES = ['Teacup', 'Pebble', 'Saucer', 'Wobble', 'Doodle', 'Marble', 'Biscuit', 'Juniper', 'Pogo', 'Twirl', 'Clover', 'Domino', 'Mango', 'Pretzel', 'Ziggy', 'Waffle', 'Comet', 'Poppy', 'Tumble', 'Button'];
const MINE = [350, 52, 150, 215, 280]; // colours you can pick
const HUES = [...MINE, 28, 95, 185, 250, 315];
const shuffle = <T>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

type State = 'menu' | 'play' | 'paused' | 'over' | 'watch';
let state: State = 'menu', beforePause: State = 'play', follow: Top | null = null, runId = 0, seenPatch = false, lastCount = 9, hopWas = 0, hudAt = 0, lesson = 0, lessonAt = 0, fell = false;
let last = performance.now(), acc = 0;
let game = make(false);
const view = new View($<HTMLCanvasElement>('scene'), game);
view.setGame(game);

function make(withYou: boolean) {
  return new Game({
    level: save.level, bots: withYou ? PLAYERS - 1 : PLAYERS, names: shuffle(NAMES.slice()),
    hues: shuffle(HUES.filter(h => !withYou || h !== save.hue)), player: withYou ? { name: 'You', hue: save.hue } : null,
  });
}
function show(id: string | null) { for (const s of ['menu', 'paused', 'over']) $(s).hidden = s !== id; }
function start() {
  audio.unlock(); audio.quiet(false);
  runId++; game = make(true); view.setGame(game); follow = game.you; state = 'play'; acc = 0; seenPatch = false; lastCount = 9; hopWas = 0; clearInput();
  $('hud').hidden = false; $('hop').hidden = false; shown = undefined; $('again2').hidden = true; show(null);
  $('hint').hidden = save.rounds >= 3;
  lesson = 0; lessonAt = 0; fell = false;
  $('hint').textContent = coarse() ? 'Drag anywhere to steer. Keep moving!' : 'Steer with the mouse, arrow keys or W A S D. Keep moving!';
}
function menu() {
  if (state === 'paused' && beforePause === 'play' && game.time >= 0) { save.rounds++; save.streak = 0; persist(); } // leaving a started round is a loss
  runId++; game = make(false); view.setGame(game); follow = null; state = 'menu'; audio.quiet(false);
  $('hud').hidden = true; $('hint').hidden = true; $('count').textContent = ''; clearInput(); paintMenu(); show('menu');
}
function pause() { if (state !== 'play' && state !== 'watch') return; beforePause = state; state = 'paused'; clearInput(); audio.quiet(true); show('paused'); }
function resume() { if (state !== 'paused') return; state = beforePause; audio.quiet(false); show(null); acc = 0; }
function coarse() { return matchMedia('(pointer: coarse)').matches; }
const ord = (n: number) => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th');
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function toast(s: string) { const t = $('toast'); t.textContent = s; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); }

const NEXT: Partial<Record<Level, 'normal' | 'hard'>> = { easy: 'normal', normal: 'hard' };
const TIPS = ['hop just before a gap, not over it.', 'stay near the middle. The edges run out of floor first.', 'a feather can catch you just as you start to fall.', 'keep turning. Leave yourself a way back.', 'you carry one charm. Picking up another sets off the first.', 'Easy has slower rivals.'];
function finish() {
  if (state !== 'play') return;
  const y = game.you!; state = 'over'; clearInput(); save.rounds++;
  const won = y.place === 1, shared = won && game.tops.filter(t => t.place === 1).length > 1;
  if (won) { save.wins[save.level]++; save.streak++; save.best = Math.max(save.best, save.streak); audio.win(); view.burst(y.x, y.y, Math.min(FLOORS - 1, y.floor), 48, 60, 7, 70); }
  else { save.streak = 0; audio.out(); }
  persist();
  $('o-title').textContent = won ? (shared ? '🏆 Shared win!' : '🏆 Last one spinning!') : `${ord(y.place)} of ${PLAYERS}`;
  $('o-why').textContent = won ? `You beat the ${save.level} bots${NEXT[save.level] && !save.wins[NEXT[save.level]!] ? `. ${NEXT[save.level] === 'hard' ? 'Hard' : 'Normal'} is next!` : ''}` : y.place <= 3 ? 'So close!' : save.rounds <= 6 ? `Tip: ${save.level === 'easy' && save.rounds === 6 ? 'a hammer cracks the floor under the three nearest rivals.' : TIPS[(save.rounds - 1) % TIPS.length]}` : 'You ran out of floor';
  $('o-time').textContent = clock(y.outAt); $('o-tiles').textContent = String(y.dropped); $('o-streak').textContent = String(save.streak);
  $('watch').hidden = game.over; $('hop').hidden = true; $('use').hidden = true; $('hint').hidden = true;
  const run = runId;
  setTimeout(() => { if (run !== runId || state !== 'over') return;
    show('over');
    // a click still meant for hopping shouldn't skip the result
    $('over').style.pointerEvents = 'none';
    setTimeout(() => { $('over').style.pointerEvents = ''; }, 600);
  }, won ? 1300 : 350);
}

// ---------- input ----------
const keys = new Set<string>();
let mouse: [number, number] | null = null, touch = -1, origin = [0, 0], stickDir: [number, number] = [0, 0];
const MAP: Record<string, [number, number]> = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
function clearInput() { keys.clear(); mouse = null; touch = -1; stickDir = [0, 0]; $('stick').hidden = true; }
function steer() {
  const y = game.you;
  if (!y || state !== 'play') return;
  let dx = 0, dy = 0;
  if (keys.size) {
    for (const k of keys) { dx += MAP[k][0]; dy += MAP[k][1]; }
    const d = Math.hypot(dx, dy); if (d) { dx /= d; dy /= d; }
  } else if (touch >= 0) [dx, dy] = stickDir;
  else if (mouse) {
    const [sx, sy] = view.screen(y); dx = mouse[0] - sx; dy = mouse[1] - sy;
    const d = Math.hypot(dx, dy), m = d < 14 ? 0 : Math.min(1, d / 55);
    dx = (dx / (d || 1)) * m; dy = (dy / (d || 1)) * m;
  }
  y.dirX = dx; y.dirY = dy;
}
function use() { if (state === 'play' && game.you) game.use(game.you); }
function hop() { if (state === 'play' && game.you) { steer(); game.hop(game.you); } }
addEventListener('keydown', e => {
  if (MAP[e.code]) { if (state === 'play') { e.preventDefault(); keys.add(e.code); mouse = null; } return; }
  if (e.repeat) return;
  if (e.code === 'Space' && state === 'play') { e.preventDefault(); hop(); }
  else if (e.code === 'KeyE' && state === 'play') use();
  else if (e.code === 'Escape' || e.code === 'KeyP') { if (state === 'paused') resume(); else pause(); }
  else if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
    if (state === 'paused') resume();
    else if (state === 'menu' || state === 'watch' || (state === 'over' && !$('over').hidden)) start();
  }
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); if (state === 'play' || state === 'watch') pause(); }); // every round is against bots, so leaving the window pauses it
$('scene').addEventListener('pointerdown', e => {
  audio.unlock();
  if (state !== 'play') return;
  e.preventDefault();
  if (e.pointerType === 'mouse') { if (e.button === 0) { if (!keys.size) mouse = [e.clientX, e.clientY]; hop(); } else if (e.button === 2) use(); return; }
  if (touch >= 0) { hop(); return; } // a second finger anywhere hops too
  touch = e.pointerId; origin = [e.clientX, e.clientY]; stickDir = [0, 0];
  const s = $('stick'); s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; s.hidden = false; $('knob').style.transform = '';
});
addEventListener('pointermove', e => {
  if (state !== 'play') return;
  if (e.pointerType === 'mouse') { if (!keys.size) mouse = [e.clientX, e.clientY]; return; }
  if (e.pointerId !== touch) return;
  const dx = e.clientX - origin[0], dy = e.clientY - origin[1], d = Math.hypot(dx, dy), k = Math.min(1, 42 / (d || 1));
  $('knob').style.transform = `translate(${dx * k}px,${dy * k}px)`;
  const m = d < 7 ? 0 : Math.min(1, d / 30);
  stickDir = [(dx / (d || 1)) * m, (dy / (d || 1)) * m];
});
const lift = (e: PointerEvent) => { if (e.pointerId === touch) { touch = -1; stickDir = [0, 0]; $('stick').hidden = true; } };
addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('resize', () => view.resize());
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (state === 'play' || state === 'watch') pause(); else audio.quiet(true); }
  else if (state !== 'paused') audio.quiet(false);
});
$('hop').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); hop(); });
$('use').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); use(); });

// ---------- buttons ----------
const on = (id: string, fn: () => void) => $(id).addEventListener('click', () => { audio.unlock(); audio.click(); fn(); $(id).blur(); });
on('play', start); on('again', start); on('again2', start); on('resume', resume); on('quit', menu); on('to-menu', menu); on('pause', pause);
on('watch', () => { state = 'watch'; show(null); $('again2').hidden = false; });
on('mute', () => { const any = save.music || save.sfx; save.music = save.sfx = !any; sound(); });
document.querySelectorAll<HTMLButtonElement>('[data-m]').forEach(b => b.addEventListener('click', () => { const k = b.dataset.m as 'music' | 'sfx'; save[k] = !save[k]; sound(); }));
function sound() {
  audio.setMusic(save.music); audio.setSfx(save.sfx); persist();
  document.querySelectorAll<HTMLButtonElement>('[data-m]').forEach(b => {
    const k = b.dataset.m as 'music' | 'sfx';
    b.textContent = `${k === 'music' ? '♪ Music' : '🔔 Sounds'}: ${save[k] ? 'On' : 'Off'}`; b.classList.toggle('off', !save[k]);
  });
  const any = save.music || save.sfx;
  $('mute').textContent = any ? '🔊' : '🔇'; $('mute').setAttribute('aria-label', any ? 'Mute' : 'Unmute');
}
MINE.forEach((h, i) => {
  const b = document.createElement('button');
  b.type = 'button'; b.style.backgroundColor = `hsl(${h} 85% 60%)`; b.dataset.h = String(h);
  b.setAttribute('aria-label', ['Pink', 'Yellow', 'Green', 'Blue', 'Purple'][i]);
  b.onclick = () => { save.hue = h; persist(); audio.click(); paintMenu(); };
  $('colors').append(b);
});
document.querySelectorAll<HTMLButtonElement>('#levels button').forEach(b => b.addEventListener('click', () => { save.level = b.dataset.l as Level; persist(); audio.click(); paintMenu(); }));
function paintMenu() {
  document.querySelectorAll<HTMLButtonElement>('#levels button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.l === save.level)));
  document.querySelectorAll<HTMLButtonElement>('#colors button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.h! === save.hue)));
  const w = save.wins[save.level];
  $('record').textContent = save.rounds ? `${w} ${save.level} ${w === 1 ? 'win' : 'wins'} · best streak ${save.best} · ${save.rounds} played` : '10 tops. 4 floors. One winner.';
}

// ---------- events ----------
function events() {
  const g = game.g;
  for (const e of game.events) {
    const loud = state !== 'menu', seen = (f: number) => Math.abs(f - view.z) < 1.3;
    if (e.t === 'touch') { if (game.tops[e.id].you && loud) audio.tap(); }
    else if (e.t === 'patch') {
      if (seen(e.floor)) view.burst(g.x[e.c], g.y[e.c], e.floor, 45, 7, 3, 70);
      if (state === 'play' && !seenPatch && game.you!.floor === e.floor && game.you!.fall < 0) {
        seenPatch = true;
        if (save.seen < 3) { save.seen++; persist(); audio.patch(); toast('✨ A falling tile mended a hole!'); }
      }
    } else if (e.t === 'smash') { if (seen(e.floor)) view.burst(g.x[e.c], g.y[e.c], e.floor, 35, 3, 2, 78); }
    else if (e.t === 'land') {
      const t = game.tops[e.id];
      if (seen(e.floor)) view.burst(t.x, t.y, e.floor, t.hue, 14, 4, 72);
      if (t.you && state === 'play') { audio.land(); view.shake = 9; teach(e.floor); if (e.floor === FLOORS - 1) toast('Last floor! Fall here and you\'re out'); else toast(`Floor ${e.floor + 1} of ${FLOORS}`); }
    } else if (e.t === 'slip') { if (game.tops[e.id].you && loud) audio.slip(); }
    else if (e.t === 'hop') { if (game.tops[e.id].you && loud) audio.hop(); }
    else if (e.t === 'bump') {
      const a = game.tops[e.id], b = game.tops[e.other];
      if ((a.you || b.you) && loud) { audio.bump(); view.shake = Math.max(view.shake, 5); view.burst((a.x + b.x) / 2, (a.y + b.y) / 2, b.floor, 50, 6, 3, 85); }
    } else if (e.t === 'out') {
      if (game.tops[e.id].you) finish();
      else if (loud) { audio.rival(); if (state === 'play' && game.left > 1) toast(`${game.tops[e.id].name} is out · ${game.left} left`); }
    } else if (e.t === 'take') {
      const t = game.tops[e.id];
      if (seen(e.floor)) view.burst(t.x, t.y, e.floor, e.kind === 'hammer' ? 12 : e.kind === 'gold' ? 45 : 195, 8, 3, 75);
      if (t.you && state === 'play') { audio.ready(); if (save.rounds < 3) say(`${coarse() ? 'Tap it' : 'Press E or right click'} ${WHEN[e.kind]}`); }
    } else if (e.t === 'charm') {
      const t = game.tops[e.id];
      if (e.kind === 'hammer') for (const id of e.hit) { const o = game.tops[id]; if (seen(o.floor)) { view.wave(o.x, o.y, o.floor, 'hammer'); view.burst(o.x, o.y, o.floor, 12, 14, 5, 70); } }
      if (seen(e.floor)) { if (e.kind !== 'hammer') view.wave(t.x, t.y, e.floor, e.kind); view.burst(t.x, t.y, e.floor, e.kind === 'hammer' ? 12 : e.kind === 'gold' ? 45 : 195, 16, 5, 75); }
      const struck = e.hit.some(id => game.tops[id].you);
      if (loud && (t.you || struck || (e.floor === view.game.you?.floor && Math.hypot(t.x - view.x, t.y - view.y) < 6))) { audio.charm(e.kind); if (struck) view.shake = Math.max(view.shake, 8); }
      if (struck && state === 'play') toast(`${t.name}'s hammer! Run!`);
      if (t.you && !t.held) $('hint').hidden = true;
      if (t.you && state === 'play') toast(e.kind === 'feather' ? 'Feather: float over holes!' : e.kind === 'hammer' ? (e.hit.length ? `Hammer: cracked ${e.hit.length === 1 ? game.tops[e.hit[0]].name + '\'s floor' : e.hit.length + ' rivals\' floors'}!` : 'Hammer: nobody near') : 'Mender: floor good as new!');
    } else if (e.t === 'edge') {
      if (loud) { audio.edge(); view.shake = 6; if (e.ring === g.R) toast('⚠ The edges are dropping!'); }
    } else if (e.t === 'over') {
      if (state === 'play') finish();
      else if (loud) { const win = game.tops.find(t => t.place === 1); if (state === 'watch') toast(`${win?.name ?? 'Nobody'} wins!`); $('watch').hidden = true; }
      const run = runId;
      if (state === 'menu') setTimeout(() => { if (run === runId) { game = make(false); view.setGame(game); follow = null; } }, 1500);
    }
  }
  game.events.length = 0;
}

const NAME: Record<Charm, string> = { feather: 'Feather', hammer: 'Hammer', gold: 'Mender' };
const WHEN: Record<Charm, string> = { feather: 'to float over holes, even as you start to fall', hammer: 'to crack the floor under the 3 nearest rivals', gold: 'to fill the holes around you' };
let shown: Charm | null | undefined;
/** The charm you carry, as a big picture button. */
function paintCharm() {
  const y = game.you!, k = state === 'over' || !y.alive ? null : y.held;
  if (k !== shown) {
    shown = k; $('use').hidden = !k;
    if (k) { const c = $<HTMLCanvasElement>('use-pic'), x = c.getContext('2d')!; x.clearRect(0, 0, 144, 144); view.charm(k, 72, 126, 108, 0, x); $('use-name').textContent = NAME[k]; $('use').setAttribute('aria-label', `Use the ${NAME[k].toLowerCase()}`); c.style.animation = 'none'; void c.offsetWidth; c.style.animation = ''; }
  }
  $('use').classList.toggle('now', k === 'feather' && y.fall >= 0 && y.fall < CATCH);
}
let boardWas = '';
function set(id: string, s: string) { const e = $(id); if (e.textContent !== s) e.textContent = s; }
/** The first three rounds explain themselves, one line at a time. */
function teach(floor = 0) {
  if (save.rounds >= 3) return;
  if (floor > 0 && floor < FLOORS - 1 && !fell) { fell = true; say('You\'re still in! Only falling off floor 4 knocks you out.'); }
  else if (fell && game.time - lessonAt < 3.5) return; // let that one be read, then carry on
  else if (lesson === 0 && game.time > 3) { lesson = 1; say(coarse() ? 'Tiles drop behind you. Tap Hop to jump a gap.' : 'Tiles drop behind you. Space or click hops a gap.'); }
  else if (lesson === 1 && game.time - lessonAt > 5) { lesson = 2; say('Run over a charm to carry it. The others want them too!'); }
  else if (lesson > 0 && game.time - lessonAt > 5) $('hint').hidden = true;
}
function say(s: string) { const h = $('hint'); h.textContent = s; h.hidden = false; lessonAt = game.time; }
function hud(now: number) {
  if (now - hudAt < 120) return;
  hudAt = now;
  const y = game.you!;
  set('left', `${game.left} left`);
  set('floor', `${y.alive ? `Floor ${Math.min(FLOORS, y.floor + 1)} of ${FLOORS}` : 'You\'re out'} · ${clock(game.seconds)}`);
  const top = game.board().slice(0, 5);
  if (!top.includes(y)) top[4] = y;
  const rows = top.map(t => `<li class="${t.you ? 'me' : ''}${t.alive ? '' : ' out'}"><i style="background:hsl(${t.hue} 85% 60%)"></i><span>${t.name}</span><em>${t.alive ? 'Floor ' + (Math.min(FLOORS - 1, t.floor) + 1) : ord(t.place)}</em></li>`).join('');
  if (rows !== boardWas) $('board').innerHTML = boardWas = rows;
  $('hop').classList.toggle('wait', y.hopWait > 0);
  if (hopWas > 0 && y.hopWait === 0 && state === 'play' && y.fall < 0) audio.ready();
  hopWas = y.hopWait;
  if (state === 'play') teach();
}

// ---------- loop ----------
const DT = 1 / 60;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (state !== 'paused') {
    acc += dt;
    while (acc >= DT) { acc -= DT; view.savePrev(); steer(); game.step(DT); events(); }
    if (state === 'play') {
      const c = game.time < 0 ? Math.ceil(-game.time / 0.8) : 0;
      if (c !== lastCount) {
        lastCount = c; $('count').textContent = c ? String(c) : 'Spin!'; audio.count(c === 0);
        if (!c) { const run = runId; setTimeout(() => { if (run === runId) $('count').textContent = ''; }, 600); }
      }
    }
  }
  if (state !== 'menu' && game.you?.alive) follow = game.you;
  else if (!follow || !follow.alive) follow = game.board().find(t => t.alive) ?? follow;
  view.draw(now / 1000, state === 'paused' ? 0 : dt, follow, acc / DT);
  if (state !== 'menu' && game.you) { hud(now); paintCharm(); }
}
for (const c of document.querySelectorAll<HTMLCanvasElement>('#charms canvas')) view.charm(c.dataset.c as Charm, 48, 84, 72, 0, c.getContext('2d')!);
sound(); paintMenu(); requestAnimationFrame(frame);

// Used by the automated play-tests.
(window as unknown as Record<string, unknown>).__ff = { get game() { return game; }, get state() { return state; }, get view() { return view; }, save, start, menu };
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => { /* offline is optional */ }); });
