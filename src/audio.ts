// All sound is made here with Web Audio: an original kalimba-style loop and short effects.
let ac: AudioContext | null = null;
let musicBus: GainNode, sfxBus: GainNode, musicOn = true, sfxOn = true, hush = false, timer = 0, next = 0, step = 0;
const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);
const MUSIC = 0.3, SFX = 0.5;

function ctx(): AudioContext | null {
  if (!ac) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ac = new C();
    musicBus = ac.createGain(); musicBus.gain.value = musicOn ? MUSIC : 0; musicBus.connect(ac.destination);
    sfxBus = ac.createGain(); sfxBus.gain.value = sfxOn ? SFX : 0; sfxBus.connect(ac.destination);
  }
  if (ac.state === 'suspended' && !hush) void ac.resume();
  return ac;
}
export function unlock() { if (ctx() && !timer) { next = ac!.currentTime + 0.1; timer = window.setInterval(schedule, 50); } }
export function setMusic(on: boolean) { musicOn = on; if (ac) musicBus.gain.setTargetAtTime(on ? MUSIC : 0, ac.currentTime, 0.08); }
export function setSfx(on: boolean) { sfxOn = on; if (ac) sfxBus.gain.setTargetAtTime(on ? SFX : 0, ac.currentTime, 0.04); }
/** Silence everything while paused or hidden. */
export function quiet(on: boolean) { hush = on; if (ac) { if (on) void ac.suspend(); else { void ac.resume(); next = Math.max(next, ac.currentTime + 0.05); } } }

function tone(f: number, t: number, dur: number, type: OscillatorType, vol: number, bus: GainNode, to = 0) {
  const o = ac!.createOscillator(), g = ac!.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.02);
}
let noiseBuf: AudioBuffer | null = null;
function noise(t: number, dur: number, vol: number, freq: number, bus: GainNode) {
  if (!noiseBuf) { noiseBuf = ac!.createBuffer(1, ac!.sampleRate / 2, ac!.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = ac!.createBufferSource(), f = ac!.createBiquadFilter(), g = ac!.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(bus); s.start(t); s.stop(t + dur);
}
// A plucked dorian figure in twelve steps over a slow bass, with a brushed shaker.
const STEP = 0.2, ROOTS = [50, 55, 48, 53], FIG = [0, 7, 12, 10, 7, 3, 0, 7, 14, 12, 7, 5];
function schedule() {
  const a = ac!; if (a.state !== 'running') return;
  if (next < a.currentTime) next = a.currentTime + 0.02;
  while (next < a.currentTime + 0.18) {
    const bar = Math.floor(step / 12) % 4, s = step % 12, r = ROOTS[bar], lift = Math.floor(step / 48) % 3;
    const n = FIG[(s + bar * 2) % 12], m = r + 12 + (n === 3 && bar > 0 ? 4 : n);
    if ((s + lift) % 4 !== 3) { tone(mtof(m), next, 0.5, 'sine', 0.2, musicBus); tone(mtof(m + 24), next, 0.12, 'sine', 0.04, musicBus); }
    if (s === 0) tone(mtof(r - 12), next, 1.1, 'triangle', 0.3, musicBus);
    if (s === 6) tone(mtof(r - 5), next, 0.8, 'triangle', 0.2, musicBus);
    if (s % 3 === 0) noise(next, 0.06, s % 6 === 3 ? 0.12 : 0.05, 5200, musicBus);
    next += STEP; step++;
  }
}
const PENTA = [62, 65, 67, 69, 72, 74, 77, 79];
let run = 0, lastTap = 0;
const go = (fn: (t: number) => void) => { const a = ctx(); if (a && sfxOn) fn(a.currentTime); };
/** Each tile you touch plays the next note up; stopping resets the run. */
export const tap = () => go(t => { if (t - lastTap > 0.7) run = 0; lastTap = t; const i = run++ % 14, k = i < 8 ? i : 14 - i; tone(mtof(PENTA[k] + 12), t, 0.16, 'sine', 0.12, sfxBus); });
export const hop = () => go(t => tone(300, t, 0.22, 'triangle', 0.25, sfxBus, 720));
export const ready = () => go(t => tone(mtof(86), t, 0.1, 'sine', 0.06, sfxBus));
export const slip = () => go(t => tone(620, t, 0.6, 'sine', 0.22, sfxBus, 130));
export const land = () => go(t => { tone(150, t, 0.18, 'sine', 0.5, sfxBus, 55); noise(t, 0.12, 0.25, 900, sfxBus); });
export const bump = () => go(t => { tone(880, t, 0.1, 'triangle', 0.2, sfxBus, 640); noise(t, 0.05, 0.2, 3000, sfxBus); });
export const patch = () => go(t => { tone(mtof(81), t, 0.3, 'sine', 0.1, sfxBus); tone(mtof(88), t + 0.06, 0.4, 'sine', 0.08, sfxBus); });
export const charm = (kind: 'feather' | 'hammer' | 'gold') => go(t => {
  if (kind === 'hammer') { tone(110, t, 0.3, 'sine', 0.5, sfxBus, 45); noise(t, 0.25, 0.35, 500, sfxBus); }
  else (kind === 'feather' ? [74, 79, 86] : [74, 78, 81, 86]).forEach((m, i) => tone(mtof(m), t + i * 0.07, 0.3, 'sine', 0.14, sfxBus));
});
export const edge = () => go(t => { tone(70, t, 0.7, 'sawtooth', 0.12, sfxBus, 45); noise(t, 0.5, 0.2, 300, sfxBus); });
export const count = (last: boolean) => go(t => tone(mtof(last ? 81 : 69), t, last ? 0.4 : 0.15, 'triangle', 0.25, sfxBus));
export const out = () => go(t => [69, 65, 62, 57].forEach((m, i) => tone(mtof(m), t + i * 0.12, 0.3, 'triangle', 0.2, sfxBus)));
export const rival = () => go(t => tone(mtof(74), t, 0.14, 'triangle', 0.1, sfxBus));
export const win = () => go(t => [62, 66, 69, 74, 78, 81].forEach((m, i) => tone(mtof(m), t + i * 0.09, 0.6, 'triangle', 0.2, sfxBus)));
export const click = () => go(t => tone(mtof(76), t, 0.07, 'sine', 0.12, sfxBus));
