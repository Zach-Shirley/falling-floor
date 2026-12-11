// One round floor of pointy-top hex tiles (hex size 1). Every floor of the tower shares this layout.
const S3 = Math.sqrt(3);
export interface Grid { R: number; n: number; x: Float64Array; y: Float64Array; ring: Int8Array; nbr: Int16Array; at(x: number, y: number): number }
export const DIRS: [number, number][] = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];

export function makeGrid(R: number): Grid {
  const W = 2 * R + 1, id = new Int16Array(W * W).fill(-1), qs: number[] = [], rs: number[] = [];
  const key = (q: number, r: number) => (Math.abs(q) > R || Math.abs(r) > R ? -1 : id[(r + R) * W + q + R]);
  for (let r = -R; r <= R; r++) for (let q = -R; q <= R; q++) {
    if (Math.abs(q + r) > R) continue;
    id[(r + R) * W + q + R] = qs.length; qs.push(q); rs.push(r);
  }
  const n = qs.length, x = new Float64Array(n), y = new Float64Array(n), ring = new Int8Array(n), nbr = new Int16Array(n * 6);
  for (let i = 0; i < n; i++) {
    x[i] = S3 * (qs[i] + rs[i] / 2); y[i] = 1.5 * rs[i];
    ring[i] = Math.max(Math.abs(qs[i]), Math.abs(rs[i]), Math.abs(qs[i] + rs[i]));
    DIRS.forEach(([dq, dr], k) => { nbr[i * 6 + k] = key(qs[i] + dq, rs[i] + dr); });
  }
  return {
    R, n, x, y, ring, nbr,
    at(px, py) {
      const r = py / 1.5, q = px / S3 - r / 2, s = -q - r;
      let a = Math.round(q), b = Math.round(r); const c = Math.round(s);
      const da = Math.abs(a - q), db = Math.abs(b - r), dc = Math.abs(c - s);
      if (da > db && da > dc) a = -b - c; else if (db > dc) b = -a - c;
      return key(a, b);
    },
  };
}
