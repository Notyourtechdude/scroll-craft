// Pass 02 checks: npx vite --port 4181 in another shell, then npm run check:pass02
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { microTexture, LAYERS, SURF, TILE_M } from '../src/materials.js';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const OUT = new URL('../review/pass02/', import.meta.url).pathname, URL_ = process.env.URL || 'http://localhost:4181/studio.html'; mkdirSync(OUT, { recursive: true });
let bad = 0; const ok = (c, t) => { console.log((c ? 'ok    ' : 'FAIL  ') + t); if (!c) bad++; }, report = {};

/* 1. packed map */
const tex = microTexture(), { data, width: S, depth: L } = tex.image;
ok(tex.colorSpace === '' && tex.format === 1023, 'micro map is RGBA data with no colour space');
report.layers = LAYERS.map((name, l) => {
  const m = [0, 0, 0, 0]; let edge = 0, inner = 0, seen = [0, 0, 0, 0].map(() => [255, 0]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) for (let c = 0; c < 4; c++) { const v = data[(l * S * S + y * S + x) * 4 + c]; m[c] += v / S / S; seen[c][0] = Math.min(seen[c][0], v); seen[c][1] = Math.max(seen[c][1], v); }
  const at = (x, y, c) => data[(l * S * S + y * S + x) * 4 + c];
  for (let y = 0; y < S; y++) for (let c = 0; c < 2; c++) { edge = Math.max(edge, Math.abs(at(0, y, c) - at(S - 1, y, c))); for (let x = 1; x < S; x++) inner = Math.max(inner, Math.abs(at(x, y, c) - at(x - 1, y, c))); }
  return { name, tileMetres: TILE_M[l], texelMm: +(TILE_M[l] / S * 1000).toFixed(2), mean: m.map((v) => +v.toFixed(1)), range: seen, seamStep: edge, largestInnerStep: inner };
});
for (const r of report.layers) {
  ok(Math.abs(r.mean[0] - 128) < 1.5 && Math.abs(r.mean[1] - 128) < 1.5, `${r.name}: slopes average flat (${r.mean[0]}, ${r.mean[1]})`);
  ok(r.seamStep <= r.largestInnerStep, `${r.name}: tiles without a step (${r.seamStep} at the border, ${r.largestInnerStep} inside)`);
}

/* 2. independent reference: GGX integrated over the strip lights, no shader formula reused */
const HALF = .1;
function reference(r) {
  const a = r * r, F0 = .9, out = [], N = 121, nAz = Math.max(24, Math.ceil(.2 / (a * .5))), nEl = Math.max(60, Math.ceil(1.5 / (a * .5)));
  for (let i = 0; i < N; i++) {
    const phi = (i / (N - 1) * 2 - 1) * Math.min(1.1, .12 + 2.6 * a), nx = Math.sin(phi), nz = Math.cos(phi), nv = nz; let L = 0;
    for (const [c, k] of [[0, 1], [2.2, .4]]) for (let u = 0; u < nAz; u++) for (let v = 0; v < nEl; v++) {
      const az = c - HALF + (u + .5) / nAz * 2 * HALF, el = -.55 + (v + .5) / nEl * 1.5, ce = Math.cos(el), lx = Math.sin(az) * ce, ly = Math.sin(el), lz = Math.cos(az) * ce, nl = nx * lx + nz * lz;
      if (nl <= 0) continue;
      const hl = Math.hypot(lx, ly, lz + 1), nh = (nx * lx + nz * (lz + 1)) / hl, d = nh * nh * (a * a - 1) + 1, D = a * a / (Math.PI * d * d);
      const g = (c0) => 2 * c0 / (c0 + Math.sqrt(a * a + (1 - a * a) * c0 * c0));
      L += k * D * g(nl) * g(nv) / (4 * nv) * F0 * ce * (2 * HALF / nAz) * (1.5 / nEl);
    }
    out.push([2 * phi * 180 / Math.PI, L]);
  }
  return out;
}
const fwhm = (pts) => { // width in degrees of reflected azimuth of the central peak
  let m = 0; pts.forEach((p, i) => { if (Math.abs(p[0]) < 25 && p[1] > pts[m][1]) m = i; else if (Math.abs(pts[m][0]) >= 25) m = i; });
  const h = pts[m][1] / 2, cross = (dir) => { for (let i = m; i > 0 && i < pts.length - 1; i += dir) { const p = pts[i], q = pts[i + dir]; if (q[1] <= h) return p[0] + (q[0] - p[0]) * (p[1] - h) / (p[1] - q[1]); } return NaN; };
  return { width: cross(1) - cross(-1), peak: pts[m][1] };
};

const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const open = async (q, w = 2400, h = 560) => { const pg = await b.newPage({ viewport: { width: w, height: h } }); pg.on('pageerror', (e) => { throw e; }); await pg.goto(URL_ + '?labels=0&' + q); await pg.waitForFunction(() => window.__studio); return pg; };
const COLS = 251, rows = Array.from({ length: 61 }, (_, i) => -.48 + i * .016);
const az = (c) => 2 * Math.asin((c + .5) / COLS * 2 - 1) * 180 / Math.PI;

let pg = await open('view=rough');
const [on, off] = await pg.evaluate((n) => { const s = window.__studio; s.draw(0, 3); const a = s.grid([0], n); s.draw(0, 0); return [a, s.grid([0], n)]; }, COLS); await pg.close();
report.roughness = on.map((g, i) => {
  const r = (i + 1) / 10, got = fwhm(g[0].map((c, k) => [az(k), (c[1] - off[i][0][k][1]) / 3]).filter((p) => Math.abs(p[0]) < 126)), want = fwhm(reference(r));
  return { roughness: r, stripWidthDeg: +got.width.toFixed(2), referenceDeg: +want.width.toFixed(2), errorPct: +((got.width / want.width - 1) * 100).toFixed(1), peak: +got.peak.toFixed(3), referencePeak: +want.peak.toFixed(3) };
});
console.table(report.roughness);
const usable = report.roughness.filter((r) => Number.isFinite(r.referenceDeg)); // at .8 the strip never falls to half height, so there is no width to compare
report.roughnessNote = `width compared for ${usable.length} of ${report.roughness.length} steps`; ok(usable.length >= 7, report.roughnessNote);
ok(usable.every((r) => Math.abs(r.errorPct) < 12), 'reflected strip width follows roughness within 12% of the numerical GGX reference');
ok(usable.every((r, i, a) => !i || r.stripWidthDeg > a[i - 1].stripWidthDeg), 'strip width grows at every roughness step');

/* 3. tangent frames */
pg = await open('view=tangent', 1400, 700); const t = await pg.evaluate(() => [window.__studio.tangent(1), window.__studio.tangent(-1)]); await pg.close(); report.tangent = { faces: t[0].faces, worstDeg: +t[0].worst.toFixed(3), flippedControlDeg: +t[1].worst.toFixed(1) };
ok(t[0].worst < .5, `bent normals match the mesh uv directions on ${t[0].faces} rotated faces (worst ${t[0].worst.toFixed(3)} deg)`); ok(t[1].worst > 20, `control: a flipped tangent is caught (${t[1].worst.toFixed(1)} deg)`);

/* 4. are the materials distinct by surface response alone, colour ignored? */
const NAMES = ['Masonry paint', 'Powder coat', 'Handled coat', 'Galvanised', 'Rubber', 'Bitumen', 'Carbon wrap', 'Glazed tile', 'Glass'];
const lum = (c) => .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
function describe(on, off) { // strip light only = lit minus unlit
  const prof = on[0].map((_, k) => on.reduce((s, r, j) => s + Math.max(lum(r[k]) - lum(off[j][k]), 0), 0) / on.length), base = off.flat().map(lum).sort((x, y) => x - y)[off.length * COLS >> 1];
  const pk = Math.max(...prof), i = prof.indexOf(pk), half = (d) => { let j = i; while (j > 0 && j < COLS - 1 && prof[j] > pk / 2) j += d; return az(j); };
  let g = 0; for (let k = 10; k < COLS - 10; k += 5) { const v = on.map((r) => lum(r[k])), m = v.reduce((x, y) => x + y) / v.length; g += Math.sqrt(v.reduce((x, y) => x + (y - m) ** 2, 0) / v.length) / m; }
  // under .002 there is no visible strip, so no width either
  return { stripRadiance: pk / 3, stripOverBody: pk / base, width: pk / 3 < .002 ? 0 : half(1) - half(-1), grain: g / 47 };
}
const differ = (x, y) => { // each limit is well above the noise of the measurement
  const w = [];
  if (Math.abs(Math.log2((x.stripRadiance + .002) / (y.stripRadiance + .002))) > .5) w.push('strip brightness');
  if (Math.abs(Math.log2((x.width + 1) / (y.width + 1))) > .35) w.push('strip width');
  if (Math.abs(x.grain - y.grain) > .02) w.push('texture');
  return w;
};
report.distinct = {};
await Promise.all([['after', ''], ['before', '&pass02=0'], ['control', '&flat=1']].map(async ([name, q]) => {
  const pg = await open('view=swatches' + q); report.distinct[name] = {};
  for (const deg of [-55, 0, 55]) {
    const [on, off] = await pg.evaluate(([d, r, n]) => { const s = window.__studio; s.draw(d, 3); const a = s.grid(r, n); s.draw(d, 0); return [a, s.grid(r, n)]; }, [deg, rows, COLS]);
    const ds = on.map((g, i) => describe(g, off[i])), same = []; let n = 0;
    for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) { n++; if (!differ(ds[i], ds[j]).length) same.push(`${NAMES[i]} = ${NAMES[j]}`); }
    report.distinct[name][deg] = { pairs: n, distinct: n - same.length, same, ...(name === 'after' ? { measured: Object.fromEntries(ds.map((d, i) => [NAMES[i], Object.fromEntries(Object.entries(d).map(([k, v]) => [k, +v.toFixed(4)]))])) } : {}) };
    console.log(name.padEnd(8), String(deg).padStart(4) + ' deg', `${n - same.length}/${n} pairs distinct`, name === 'control' ? '' : same.join('; '));
    if (name === 'after' && deg === 0) console.table(report.distinct.after[0].measured);
  }
  await pg.close();
}));
ok(Object.values(report.distinct.after).every((r) => r.distinct === r.pairs), 'every pair stays distinct at all three light angles, colour ignored');
ok(Object.values(report.distinct.control).every((r) => r.distinct === 0), 'control: nine identical tubes are reported as identical');
await b.close();
writeFileSync(OUT + 'checks.json', JSON.stringify(report, null, 1));
console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
