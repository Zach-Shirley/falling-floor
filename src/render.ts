// Looks straight down the tower: lower floors shrink toward the middle of the screen, so whatever shows through a
// hole is what you'd land on. Glazed tiles; a patched tile is mended with gold.
import { FLOAT, FLOORS, GONE, MEND, REACH, type Charm, HOP_TIME, HOP_WAIT, PATCH, type Game, type Top } from './game';

const GLAZE: [number, number, number][] = [[14, 78, 66], [40, 82, 62], [168, 48, 48], [222, 56, 56]]; // coral, honey, jade, blue
const DEPTH = 0.78; // each floor down is this much smaller
interface Spark { x: number; y: number; z: number; vx: number; vy: number; life: number; max: number; size: number; color: string }
type Kind = 'a' | 'b' | 'hot' | 'patch';
const KINDS: Kind[] = ['a', 'b', 'hot', 'patch'];
const depth = (t: Top) => t.floor + (t.fall >= 0 ? Math.min(1, t.fall * t.fall * 0.6 + t.fall * 0.4) : 0);

export class View {
  ctx: CanvasRenderingContext2D; w = 1; h = 1; dpr = 1; unit = 30;
  x = 0; y = 0; z = 0; shake = 0; sparks: Spark[] = [];
  private sky = document.createElement('canvas');
  private atlas = document.createElement('canvas'); // every tile look, in one sheet
  private cw = 0; private ch = 0;
  private labels = new Map<string, HTMLCanvasElement>();
  private prev = new Map<number, [number, number, number]>();
  private spin = 0;

  constructor(public canvas: HTMLCanvasElement, public game: Game) { this.ctx = canvas.getContext('2d')!; this.resize(); }

  resize() {
    this.w = innerWidth; this.h = innerHeight; this.dpr = Math.min(devicePixelRatio || 1, 2, Math.max(1, Math.sqrt(4.5e6 / (this.w * this.h)))); // very large screens draw a little softer, and smoother
    this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr);
    this.unit = Math.max(21, Math.min(46, Math.min(this.w / 15.5, this.h / 15)));
    this.paintTiles(); this.labels.clear();
    this.sky.width = 64; this.sky.height = 128;
    const c = this.sky.getContext('2d')!, g = c.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#2a2350'); g.addColorStop(0.55, '#4b3470'); g.addColorStop(1, '#23395e');
    c.fillStyle = g; c.fillRect(0, 0, 64, 128);
  }
  setGame(g: Game) { this.game = g; this.prev.clear(); this.labels.clear(); this.sparks = []; this.waves = []; const t = g.you ?? g.tops[0]; this.x = t.x; this.y = t.y; this.z = -0.6; }
  savePrev() { for (const t of this.game.tops) this.prev.set(t.id, [t.x, t.y, depth(t)]); }
  private at(t: Top, a: number): [number, number, number] {
    const p = this.prev.get(t.id), z = depth(t);
    return p ? [p[0] + (t.x - p[0]) * a, p[1] + (t.y - p[1]) * a, p[2] + (z - p[2]) * a] : [t.x, t.y, z];
  }
  screen(t: Top): [number, number] { const s = this.unit * DEPTH ** (depth(t) - this.z); return [this.w / 2 + (t.x - this.x) * s, this.h / 2 + (t.y - this.y) * s]; }

  burst(x: number, y: number, z: number, hue: number, n: number, speed = 3, light = 65) {
    for (let i = 0; i < n && this.sparks.length < 300; i++) {
      const a = Math.random() * 7, v = speed * (0.3 + Math.random()), max = 0.35 + Math.random() * 0.4;
      this.sparks.push({ x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: max, max, size: 0.06 + Math.random() * 0.1, color: `hsl(${hue} 85% ${light}%)` });
    }
  }

  /** All the tile looks are painted up front into one sheet: copying from it is cheap, and nothing is built mid-round. */
  private paintTiles() {
    const u = this.unit * this.dpr;
    this.cw = Math.ceil(u * 2); this.ch = Math.ceil(u * 2.4);
    this.atlas.width = this.cw * KINDS.length; this.atlas.height = this.ch * FLOORS;
    const x = this.atlas.getContext('2d')!;
    for (let f = 0; f < FLOORS; f++) KINDS.forEach((k, i) => {
      x.save(); x.beginPath(); x.rect(i * this.cw, f * this.ch, this.cw, this.ch); x.clip();
      x.translate((i + 0.5) * this.cw, f * this.ch + u * 1.05); this.tile(x, f, k); x.restore();
    });
  }
  private tile(x: CanvasRenderingContext2D, floor: number, kind: Kind) {
    const u = this.unit * this.dpr, [h, s, l] = GLAZE[floor];
    const hex = (r: number, dy = 0) => { x.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + (k * Math.PI) / 3; x.lineTo(Math.cos(a) * r * u, Math.sin(a) * r * u + dy); } x.closePath(); };
    const line = (pts: number[][]) => { x.beginPath(); for (const p of pts) for (let i = 0; i < p.length; i += 2) i ? x.lineTo(p[i] * u, p[i + 1] * u) : x.moveTo(p[i] * u, p[i + 1] * u); x.stroke(); };
    const light = kind === 'a' ? l : kind === 'b' ? l - 5 : kind === 'hot' ? Math.min(88, l + 20) : l - 2, sat = kind === 'hot' ? 95 : s;
    x.fillStyle = `hsl(${h} ${s}% ${l - 32}%)`; hex(0.95, u * 0.24); x.fill();
    x.fillStyle = `hsl(${h} ${sat}% ${light - 10}%)`; hex(0.95); x.fill();
    const g = x.createLinearGradient(0, -u, 0, u); g.addColorStop(0, `hsl(${h} ${sat}% ${light + 8}%)`); g.addColorStop(1, `hsl(${h} ${sat}% ${light - 4}%)`);
    x.fillStyle = g; hex(0.82, -u * 0.02); x.fill();
    x.lineJoin = x.lineCap = 'round';
    if (kind === 'hot') {
      x.strokeStyle = `hsl(${h} 60% 30% / 0.7)`; x.lineWidth = u * 0.06;
      line([[-0.5, -0.3, -0.1, -0.05, 0.1, -0.35], [-0.1, -0.05, 0.05, 0.3, 0.5, 0.35]]);
    } else if (kind === 'patch') {
      for (const [col, w] of [['#8a5a12', 0.15], ['#ffd56a', 0.085]] as const) {
        x.strokeStyle = col; x.lineWidth = u * w;
        line([[-0.68, -0.12, -0.18, 0.06, 0.12, -0.64], [-0.18, 0.06, 0.1, 0.34, 0.62, 0.12], [0.1, 0.34, -0.1, 0.72]]);
      }
    } else {
      x.strokeStyle = `hsl(${h} 90% 90% / 0.35)`; x.lineWidth = u * 0.05; line([[-0.55, -0.3, 0, -0.62, 0.28, -0.46]]);
      if (kind === 'b') { x.strokeStyle = `hsl(${h} 60% ${l - 18}% / 0.3)`; hex(0.36); x.stroke(); }
    }
  }
  private blit(floor: number, kind: Kind, sx: number, sy: number, s: number) {
    const k = s / this.unit / this.dpr, u = this.unit * this.dpr;
    const w = this.cw, h = this.ch;
    this.ctx.drawImage(this.atlas, KINDS.indexOf(kind) * w, floor * h, w, h, sx - (w / 2) * k, sy - u * 1.05 * k, w * k, h * k);
  }

  draw(now: number, dt: number, focus: Top | null, alpha: number) {
    const { ctx, game, w, h } = this, g = game.g;
    this.spin += dt * 14;
    if (focus) {
      const [fx, fy, fz] = this.at(focus, alpha), k = 1 - Math.exp(-dt * 9);
      this.x += (fx - this.x) * k; this.y += (fy - this.y) * k;
      this.z += (Math.min(fz, FLOORS - 0.4) - this.z) * (1 - Math.exp(-dt * 7));
    }
    this.shake = Math.max(0, this.shake - dt * 26);
    const ox = w / 2 + (Math.random() - 0.5) * this.shake, oy = h / 2 + (Math.random() - 0.5) * this.shake;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); ctx.globalAlpha = 1;
    ctx.drawImage(this.sky, 0, 0, w, h);
    for (const q of this.sparks) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; }
    this.sparks = this.sparks.filter(q => q.life > 0);
    for (const q of this.waves) q.t += dt;
    this.waves = this.waves.filter(q => q.t < 0.5);
    const scale = (z: number) => this.unit * DEPTH ** (z - this.z);
    // Floors behind the camera fade out fast, so a drop feels like diving through.
    const fade = (z: number) => Math.max(0, Math.min(1, 1 - (this.z - z) * 2.2));
    const deepest = Math.min(FLOORS - 1, Math.floor(this.z + 2.4));
    for (let f = deepest; f >= 0; f--) {
      // Between this floor and the next one down: dropping tiles and falling tops.
      for (const q of game.falling) {
        if (q.floor !== f) continue;
        const z = f + q.t * q.t * 0.6 + q.t * 0.4, a = fade(z);
        if (a <= 0) continue;
        const s = scale(z), sx = ox + (g.x[q.c] - this.x) * s, sy = oy + (g.y[q.c] - this.y) * s;
        if (sx < -s * 2 || sx > w + s * 2 || sy < -s * 2 || sy > h + s * 2) continue;
        ctx.globalAlpha = a * (f === FLOORS - 1 || q.weak ? 1 - q.t * 0.9 : 1);
        this.blit(f, q.weak ? 'patch' : 'hot', sx, sy, s);
      }
      for (const t of game.tops) if (t.alive && t.floor === f && t.fall >= 0) this.top(t, alpha, ox, oy, scale, fade, now);
      ctx.globalAlpha = 1;
      const a = fade(f);
      if (a <= 0) continue;
      if (f < deepest) { // haze over what's below
        ctx.globalAlpha = Math.max(0, Math.min(0.5, (f + 1 - this.z) * 0.5)) * a;
        ctx.fillStyle = '#2b2452'; ctx.fillRect(0, 0, w, h);
      }
      ctx.globalAlpha = a;
      const s = scale(f), tiles = game.tiles[f], heat = game.heat[f];
      for (let c = 0; c < g.n; c++) {
        if (tiles[c] === GONE) continue;
        let sx = ox + (g.x[c] - this.x) * s, sy = oy + (g.y[c] - this.y) * s;
        if (sx < -s * 1.2 || sx > w + s * 1.2 || sy < -s * 1.6 || sy > h + s * 1.2) continue;
        if (f > 0 && this.hidden(f, sx - ox, sy - oy, s, fade)) continue;
        const hot = heat[c] > 0;
        if (hot) { sx += Math.sin(now * 55 + c) * s * 0.03; sy += s * 0.1 * (1 - Math.min(1, heat[c] / 0.6)); }
        this.blit(f, tiles[c] === PATCH ? 'patch' : hot ? 'hot' : g.ring[c] % 2 ? 'a' : 'b', sx, sy, s);
        if (hot && tiles[c] === PATCH) { ctx.globalAlpha = a * 0.4; this.blit(f, 'hot', sx, sy, s); ctx.globalAlpha = a; }
      }
      this.rail(s, ox, oy);
      for (const q of game.charms) if (q.floor === f) {
        const sx = ox + (g.x[q.c] - this.x) * s, sy = oy + (g.y[q.c] - this.y) * s;
        if (sx > -s && sx < w + s && sy > -s && sy < h + s * 2 && !(f > 0 && this.hidden(f, sx - ox, sy - oy, s, fade))) this.charm(q.kind, sx, sy, s, now);
      }
      for (const q of this.waves) if (q.z === f) { ctx.globalAlpha = a * (1 - q.t / 0.5); ctx.strokeStyle = `hsl(${q.hue} 95% 70%)`; ctx.lineWidth = s * 0.16; ctx.beginPath(); ctx.arc(ox + (q.x - this.x) * s, oy + (q.y - this.y) * s, q.r * s * (0.2 + 0.8 * Math.sqrt(q.t / 0.5)), 0, 7); ctx.stroke(); ctx.globalAlpha = a; }
      // Where anyone dropping from above is about to land
      for (const t of game.tops) {
        if (!t.alive || t.fall < 0 || t.floor !== f - 1) continue;
        const [x, y] = this.at(t, alpha);
        ctx.globalAlpha = a * 0.45 * t.fall; ctx.fillStyle = '#100a24';
        ctx.beginPath(); ctx.arc(ox + (x - this.x) * s, oy + (y - this.y) * s, s * (0.3 + 0.35 * t.fall), 0, 7); ctx.fill();
      }
      for (const q of this.sparks) {
        if (q.z !== f) continue;
        ctx.globalAlpha = a * (q.life / q.max); ctx.fillStyle = q.color;
        const d = q.size * s * 1.8; ctx.fillRect(ox + (q.x - this.x) * s - d / 2, oy + (q.y - this.y) * s - d / 2, d, d);
      }
      const here = game.tops.filter(t => t.alive && t.floor === f && t.fall < 0).sort((p, q) => p.y - q.y);
      for (const t of here) this.top(t, alpha, ox, oy, scale, fade, now);
      ctx.globalAlpha = 1;
    }
  }

  /** Is this spot wholly behind standing tiles of the floor above? Then there's no need to draw it. */
  private hidden(f: number, dx: number, dy: number, s: number, fade: (z: number) => number) {
    if (fade(f - 1) < 1) return false;
    const { g } = this.game, up = s / DEPTH, x = this.x + dx / up, y = this.y + dy / up, tiles = this.game.tiles[f - 1], heat = this.game.heat[f - 1];
    for (let k = -1; k < 6; k++) {
      const a = (k * Math.PI) / 3 + Math.PI / 6, r = k < 0 ? 0 : 1, c = g.at(x + Math.cos(a) * r, y + Math.sin(a) * r);
      if (c < 0 || tiles[c] === GONE || heat[c] > 0) return false;
    }
    return true;
  }
  /** A name, outlined, drawn once and reused: outlined text is slow to draw every frame. */
  private label(t: Top) {
    let c = this.labels.get(t.name);
    if (c) return c;
    const px = Math.round(Math.max(11, this.unit * 0.36) * this.dpr), font = `700 ${px}px system-ui, sans-serif`;
    c = document.createElement('canvas');
    let x = c.getContext('2d')!; x.font = font;
    c.width = Math.ceil(x.measureText(t.name).width + 8 * this.dpr); c.height = Math.ceil(px * 1.5);
    x = c.getContext('2d')!; x.font = font; x.textAlign = 'center'; x.lineJoin = 'round'; x.lineWidth = 3 * this.dpr; x.strokeStyle = 'rgba(30,16,60,0.75)';
    x.strokeText(t.name, c.width / 2, px * 1.1); x.fillStyle = t.you ? '#fff' : `hsl(${t.hue} 90% 88%)`; x.fillText(t.name, c.width / 2, px * 1.1);
    this.labels.set(t.name, c);
    return c;
  }

  waves: { x: number; y: number; z: number; t: number; r: number; hue: number }[] = []; // rings that spread when a charm goes off
  wave(x: number, y: number, z: number, kind: Charm) { this.waves.push({ x, y, z, t: 0, r: kind === 'hammer' ? REACH + 0.3 : kind === 'gold' ? MEND : 1.6, hue: kind === 'hammer' ? 10 : kind === 'gold' ? 45 : 195 }); }

  /** A bobbing token over its tile. */
  charm(kind: Charm, sx: number, sy: number, s: number, now: number, ctx = this.ctx) {
    const r = s * 0.6, y = sy - s * (0.5 + 0.07 * Math.sin(now * 3.5 + sx * 0.01));
    ctx.fillStyle = 'rgba(20,10,40,0.35)'; ctx.beginPath(); ctx.ellipse(sx, sy + r * 0.2, r * 0.7, r * 0.34, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(sx, y, r * 1.08, 0, 7); ctx.fill();
    ctx.fillStyle = kind === 'feather' ? '#2f9fd0' : kind === 'hammer' ? '#d8432f' : '#e0a21a'; ctx.beginPath(); ctx.arc(sx, y, r * 0.92, 0, 7); ctx.fill();
    ctx.save(); ctx.translate(sx, y); ctx.scale(r, r); ctx.fillStyle = ctx.strokeStyle = '#fff'; ctx.lineCap = ctx.lineJoin = 'round';
    if (kind === 'feather') { ctx.rotate(0.6); ctx.beginPath(); ctx.moveTo(0, -0.66); ctx.quadraticCurveTo(0.46, -0.1, 0.06, 0.4); ctx.lineTo(-0.06, 0.4); ctx.quadraticCurveTo(-0.46, -0.1, 0, -0.66); ctx.fill(); ctx.lineWidth = 0.12; ctx.beginPath(); ctx.moveTo(0, 0.3); ctx.lineTo(0, 0.68); ctx.stroke(); }
    else if (kind === 'hammer') { ctx.rotate(0.6); ctx.fillRect(-0.44, -0.56, 0.88, 0.4); ctx.fillRect(-0.09, -0.3, 0.18, 0.94); }
    else { ctx.lineWidth = 0.17; ctx.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + (k * Math.PI) / 3; ctx.lineTo(Math.cos(a) * 0.56, Math.sin(a) * 0.56); } ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-0.22, 0); ctx.lineTo(0.22, 0); ctx.moveTo(0, -0.22); ctx.lineTo(0, 0.22); ctx.stroke(); }
    ctx.restore();
  }

  private rail(s: number, ox: number, oy: number) {
    const { ctx } = this, r = (this.game.g.R * 1.5 + 1.15) / Math.cos(Math.PI / 6);
    ctx.beginPath();
    for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; ctx.lineTo(ox + (Math.cos(a) * r - this.x) * s, oy + (Math.sin(a) * r - this.y) * s); }
    ctx.closePath(); ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(255,226,160,0.55)'; ctx.lineWidth = s * 0.12; ctx.stroke();
  }

  /** A spinning top: a point, a striped bowl and a knob. */
  private top(t: Top, alpha: number, ox: number, oy: number, scale: (z: number) => number, fade: (z: number) => number, now: number) {
    const { ctx } = this, [x, y, z] = this.at(t, alpha), a = fade(z);
    if (a <= 0) return;
    const s = scale(z), sx = ox + (x - this.x) * s, sy = oy + (y - this.y) * s;
    if (sx < -60 || sx > this.w + 60 || sy < -60 || sy > this.h + 60) return;
    const air = t.hop > 0 ? Math.sin((1 - t.hop / HOP_TIME) * Math.PI) : t.float > 0 ? Math.min(0.6, t.float * 1.5, (FLOAT - t.float) * 3) + Math.sin(now * 5) * 0.05 : 0, r = s * 0.5, up = air * s * 1.1, down = t.fall >= 0;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(sx, sy);
    if (!down) {
      ctx.fillStyle = 'rgba(20,10,40,0.4)'; ctx.beginPath(); ctx.ellipse(0, r * 0.35, r * (1 - air * 0.3), r * 0.5 * (1 - air * 0.3), 0, 0, 7); ctx.fill();
      if (t.you) { // your ring, with the hop wait sweeping round it
        ctx.lineWidth = Math.max(2, s * 0.07);
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.ellipse(0, r * 0.35, r * 1.3, r * 0.75, 0, 0, 7); ctx.stroke();
        if (t.hopWait > 0) { ctx.strokeStyle = 'rgba(40,20,70,0.8)'; ctx.beginPath(); ctx.ellipse(0, r * 0.35, r * 1.3, r * 0.75, 0, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * t.hopWait) / HOP_WAIT); ctx.stroke(); }
      }
    }
    if (t.float > 0 && !(t.float < 0.9 && Math.sin(now * 26) < 0)) { // the feather's ring, running down
      ctx.strokeStyle = '#9fe6ff'; ctx.lineWidth = Math.max(2, s * 0.09); ctx.beginPath(); ctx.ellipse(0, -up - r * 0.3, r * 1.45, r * 1.2, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (t.float / FLOAT)); ctx.stroke();
    }
    ctx.translate(0, -up); ctx.rotate(t.vx * 0.035 + (down ? Math.sin(now * 18) * 0.3 : Math.sin(now * 9 + t.id) * 0.05));
    ctx.fillStyle = '#e9d8b4'; ctx.beginPath(); ctx.moveTo(-r * 0.25, 0); ctx.lineTo(0, r * 0.5); ctx.lineTo(r * 0.25, 0); ctx.fill();
    ctx.fillStyle = `hsl(${t.hue} 65% 36%)`; ctx.beginPath(); ctx.moveTo(-r, -r * 0.45); ctx.quadraticCurveTo(-r * 0.75, r * 0.3, 0, r * 0.32); ctx.quadraticCurveTo(r * 0.75, r * 0.3, r, -r * 0.45); ctx.fill();
    ctx.fillStyle = `hsl(${t.hue} 85% 60%)`; ctx.beginPath(); ctx.ellipse(0, -r * 0.45, r, r * 0.62, 0, 0, 7); ctx.fill();
    ctx.fillStyle = `hsl(${t.hue} 90% 82%)`;
    for (let q = 0; q < 3; q++) { const p = this.spin + t.id + (q * Math.PI * 2) / 3; ctx.beginPath(); ctx.moveTo(0, -r * 0.45); ctx.ellipse(0, -r * 0.45, r * 0.9, r * 0.54, 0, p, p + 0.65); ctx.fill(); }
    ctx.fillStyle = '#fff3d6'; ctx.beginPath(); ctx.ellipse(0, -r * 0.55, r * 0.26, r * 0.2, 0, 0, 7); ctx.fill();
    ctx.fillRect(-r * 0.12, -r * 0.95, r * 0.24, r * 0.4); ctx.beginPath(); ctx.arc(0, -r * 0.97, r * 0.17, 0, 7); ctx.fill();
    ctx.restore();
    if (!down && z - this.z < 0.5) {
      const n = this.label(t), lw = n.width / this.dpr, lh = n.height / this.dpr;
      ctx.globalAlpha = a; ctx.drawImage(n, sx - lw / 2, sy - r * 1.55 - up - lh * 0.73, lw, lh);
      if (t.held) this.charm(t.held, sx + r * 1.25, sy - up, s * 0.55, 0); // what they carry, so you can see a hammer coming
    }
    ctx.globalAlpha = 1;
  }
}
