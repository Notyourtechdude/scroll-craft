// PASS 01 / terrain silhouette.
// A deterministic, erosion-INSPIRED height field. Nothing here simulates sediment or water over
// time: broad ridges and a valley come first, ridged noise is domain-warped on top, then gullies
// are cut along flow-routing lines computed once on the finished slopes. No three.js, no
// Math.random, so scripts/pass01-check.mjs can test exactly what the site renders.

export const FIELD = { size: 720, tiles: 10, gullyMin: 48 };

const ss = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

function hash(ix, iz, s) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, z, s) {
  const ix = Math.floor(x), iz = Math.floor(z);
  let fx = x - ix, fz = z - iz;
  fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10); fz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  return mix(mix(hash(ix, iz, s), hash(ix + 1, iz, s), fx), mix(hash(ix, iz + 1, s), hash(ix + 1, iz + 1, s), fx), fz);
}
function fbm(x, z, s, o) {
  let a = .5, v = 0, n = 0;
  for (let i = 0; i < o; i++) { v += a * noise(x, z, s + i); n += a; const t = x * 1.62 + z * 1.18; z = z * 1.62 - x * 1.18; x = t; a *= .5; }
  return v / n;
}
function ridged(x, z, s, o) {
  let a = .5, v = 0, n = 0, w = 1;
  for (let i = 0; i < o; i++) {
    let r = 1 - Math.abs(noise(x, z, s + i) * 2 - 1); r *= r;
    v += a * r * w; n += a; w = Math.min(1, r * 1.9);
    const t = x * 1.62 + z * 1.18; z = z * 1.62 - x * 1.18; x = t; a *= .44;
  }
  return v / n;
}

const bend = (z) => 34 * (Math.sin(z * .011 + .4) - Math.sin(.4));
/** Distance from the valley centre line, which passes through the building at the origin. */
export const valleyDistance = (x, z) => Math.abs(x - bend(z));
/** 0 on the valley floor and around the plot, 1 where the pass is free to shape rock. */
export function shapeMask(x, z) {
  return ss(66, 185, valleyDistance(x, z) + (fbm(x * .012, z * .012, 91, 2) - .5) * 96) * ss(74, 140, Math.hypot(x, z));
}

function baseHeight(x, z) {
  const r = Math.hypot(x, z), m = shapeMask(x, z);
  const floor = (fbm(x * .035, z * .035, 5, 3) - .5) * 2.4 * ss(26, 80, r);
  if (m <= 0) return floor;
  // 1. broad ridges, rising away from the valley so that slopes drain into it
  const rise = valleyDistance(x, z) - 60;
  const broad = m * (8 + 62 * (1 - Math.exp(-Math.max(rise, 0) / 170)) + 34 * (fbm(x * .0078, z * .0078, 11, 2) - .35));
  // 2. domain-warped ridged noise, masked by elevation so it cannot roughen the valley
  const wx = x + (fbm(x * .013, z * .013, 31, 3) - .5) * 74, wz = z + (fbm(x * .013, z * .013, 47, 3) - .5) * 74;
  const elev = ss(4, 40, broad);
  return floor + broad + 42 * elev * (ridged(wx * .0092, wz * .0092, 61, 5) - .2);
}

export function buildField({ cellsPerTile = 36 } = {}) {
  const cells = FIELD.tiles * cellsPerTile, N = cells + 1, step = FIELD.size / cells, half = FIELD.size / 2;
  const h = new Float64Array(N * N), mask = new Float32Array(N * N);
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
    const x = -half + i * step, z = -half + j * step;
    mask[k] = shapeMask(x, z); h[k] = baseHeight(x, z);
  }

  // lower lone points: a cell may stand only a little above ground 8 units away on every side
  for (let pass = 0; pass < 4; pass++) {
    const o = h.slice(), R = Math.max(2, Math.round(8 / step));
    for (let j = R; j < N - R; j++) for (let i = R; i < N - R; i++) {
      const k = j * N + i, top = Math.max(o[k + R], o[k - R], o[k + R * N], o[k - R * N]) + .5;
      if (mask[k] > 0 && o[k] > top) h[k] = top + (o[k] - top) * .1;
    }
  }

  /* 3. flow routing: priority-flood gives every cell a downhill path to the domain edge */
  const fill = new Float64Array(N * N).fill(Infinity), recv = new Int32Array(N * N).fill(-1);
  const heap = [], order = [], seen = new Uint8Array(N * N);
  const less = (a, b) => fill[a] < fill[b] || (fill[a] === fill[b] && a < b);
  const push = (v) => { let i = heap.push(v) - 1; while (i) { const q = (i - 1) >> 1; if (!less(heap[i], heap[q])) break; [heap[i], heap[q]] = [heap[q], heap[i]]; i = q; } };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last; let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && less(heap[c + 1], heap[c])) c++; if (!less(heap[c], heap[i])) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; }
    }
    return top;
  };
  for (let i = 0; i < N; i++) for (const k of [i, (N - 1) * N + i, i * N, i * N + N - 1]) if (!seen[k]) { seen[k] = 1; fill[k] = h[k]; push(k); }
  const D8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  while (heap.length) {
    const c = pop(), ci = c % N, cj = (c / N) | 0; order.push(c);
    for (const [di, dj] of D8) {
      const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= N || j >= N) continue;
      const n = j * N + i; if (seen[n]) continue;
      seen[n] = 1; fill[n] = Math.max(h[n], fill[c] + 1e-3 + .02 * hash(n, c, 7)); recv[n] = c; push(n);
    }
  }
  // close most of each pit so gullies cross slopes, not lake beds
  for (let k = 0; k < N * N; k++) if (mask[k] > 0 && fill[k] < Infinity) h[k] = mix(h[k], fill[k], .8 * ss(0, .1, mask[k]));
  for (const c of order) { // steepest descent on the filled surface: gullies follow the slope
    if (recv[c] < 0) continue;
    const ci = c % N, cj = (c / N) | 0; let best = 0, r = recv[c];
    for (const [di, dj, d] of D8) {
      const i = ci + di, j = cj + dj; if (i < 0 || j < 0 || i >= N || j >= N) continue;
      const n = j * N + i, s = (fill[c] - fill[n]) / d; if (s > best) { best = s; r = n; }
    }
    recv[c] = r;
  }
  const cellArea = step * step / 4, acc = new Float32Array(N * N).fill(cellArea);
  for (let q = order.length - 1; q >= 0; q--) { const c = order[q]; if (recv[c] >= 0) acc[recv[c]] += acc[c]; }

  /* 4. carve: depth from drainage area, masked by elevation and steepness, then V-shaped banks */
  const at = (i, j) => h[Math.min(Math.max(j, 0), N - 1) * N + Math.min(Math.max(i, 0), N - 1)];
  const depth = new Float32Array(N * N);
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
    if (acc[k] < FIELD.gullyMin * .4 || mask[k] <= 0) continue;
    const steep = Math.hypot(at(i + 1, j) - at(i - 1, j), at(i, j + 1) - at(i, j - 1)) / (2 * step);
    depth[k] = 11 * ss(5.6, 11.5, Math.log2(acc[k])) * ss(.03, .3, steep) * ss(3, 20, h[k]) * mask[k];
  }
  const bank = .62 * step;
  const relax = (k, i, j, di, dj, w) => { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= N || b >= N) return; const v = depth[b * N + a] - bank * w; if (v > depth[k]) depth[k] = v; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i; relax(k, i, j, -1, 0, 1); relax(k, i, j, 0, -1, 1); relax(k, i, j, -1, -1, 1.414); relax(k, i, j, 1, -1, 1.414); }
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) { const k = j * N + i; relax(k, i, j, 1, 0, 1); relax(k, i, j, 0, 1, 1); relax(k, i, j, 1, 1, 1.414); relax(k, i, j, -1, 1, 1.414); }
  // one binomial blur: no cell-sized teeth on crests, the mesh only carries what it can resolve
  const blur = (a) => { const o = a.slice(); for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; if (mask[k] > 0) o[k] = (4 * a[k] + 2 * (a[k - 1] + a[k + 1] + a[k - N] + a[k + N]) + a[k - N - 1] + a[k - N + 1] + a[k + N - 1] + a[k + N + 1]) / 16; } a.set(o); };
  blur(depth); blur(h);
  for (let k = 0; k < N * N; k++) { depth[k] *= ss(0, .12, mask[k]); h[k] -= depth[k]; }
  // keep each gully connected: a bed may never sit below the bed it drains into
  for (const c of order) { const r = recv[c]; if (r >= 0 && acc[c] >= FIELD.gullyMin && mask[c] > .02 && h[c] < h[r] + 1e-3) h[c] = h[r] + 1e-3; }

  const height = Float32Array.from(h);
  const sample = (x, z) => {
    const fx = Math.min(Math.max((x + half) / step, 0), cells - 1e-6), fz = Math.min(Math.max((z + half) / step, 0), cells - 1e-6);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * N + i;
    return mix(mix(height[k], height[k + 1], u), mix(height[k + N], height[k + N + 1], u), v);
  };
  return { N, step, half, cells, cellsPerTile, height, depth, mask, acc, recv, sample };
}

/** Vertex data for one tile. Heights and normals are read from the shared field, so a border
 *  vertex is the same number in both tiles that touch it. aN = normal.xyz + gully depth (int16). */
export function tileArrays(f, tx, tz, c = f.cellsPerTile) {
  const n = c + 1, pos = new Float32Array(n * n * 3), aN = new Int16Array(n * n * 4);
  const H = (i, j) => f.height[Math.min(Math.max(j, 0), f.N - 1) * f.N + Math.min(Math.max(i, 0), f.N - 1)];
  for (let b = 0, k = 0; b < n; b++) for (let a = 0; a < n; a++, k++) {
    const i = tx * c + a, j = tz * c + b;
    pos[k * 3] = -f.half + i * f.step; pos[k * 3 + 1] = H(i, j); pos[k * 3 + 2] = -f.half + j * f.step;
    const nx = H(i - 1, j) - H(i + 1, j), nz = H(i, j - 1) - H(i, j + 1), ny = 2 * f.step, l = Math.hypot(nx, ny, nz);
    aN[k * 4] = Math.round(nx / l * 32767); aN[k * 4 + 1] = Math.round(ny / l * 32767); aN[k * 4 + 2] = Math.round(nz / l * 32767);
    aN[k * 4 + 3] = Math.round(Math.min(f.depth[j * f.N + i] / 12, 1) * 32767);
  }
  return { pos, aN };
}
export function tileIndex(c) {
  const n = c + 1, idx = new (n * n > 65535 ? Uint32Array : Uint16Array)(c * c * 6);
  for (let j = 0, q = 0; j < c; j++) for (let i = 0; i < c; i++) {
    const k = j * n + i;
    idx[q++] = k; idx[q++] = k + n; idx[q++] = k + 1; idx[q++] = k + 1; idx[q++] = k + n; idx[q++] = k + n + 1;
  }
  return idx;
}
