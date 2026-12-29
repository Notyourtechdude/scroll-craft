// Numeric review of Pass 01. Run: npm run check:pass01
import { FIELD, buildField, tileArrays, shapeMask } from '../src/heightfield.js';
import { KEYS, sampleRig } from '../src/rig.js';
import * as THREE from 'three';

let failed = 0;
const report = (name, ok, detail) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`); };

for (const [label, c] of [['desktop', 36], ['mobile', 24]]) {
  console.log(`\n${label} (${c} cells per tile)`);
  const t = performance.now(), f = buildField({ cellsPerTile: c }), ms = performance.now() - t, g = buildField({ cellsPerTile: c });
  report('deterministic', f.height.every((v, i) => v === g.height[i]), `two builds identical, ${ms.toFixed(0)} ms each in Node`);

  // shared borders: same position and same normal in both tiles
  const n = c + 1, tile = new Map(), get = (x, z) => { const k = `${x},${z}`; if (!tile.has(k)) tile.set(k, tileArrays(f, x, z)); return tile.get(k); };
  let pairs = 0, dp = 0, dn = 0;
  const cmp = (A, a, B, b) => { pairs++; for (let q = 0; q < 3; q++) dp = Math.max(dp, Math.abs(A.pos[a * 3 + q] - B.pos[b * 3 + q])); for (let q = 0; q < 4; q++) dn = Math.max(dn, Math.abs(A.aN[a * 4 + q] - B.aN[b * 4 + q])); };
  for (let z = 0; z < FIELD.tiles; z++) for (let x = 0; x < FIELD.tiles; x++) for (let i = 0; i < n; i++) {
    if (x + 1 < FIELD.tiles) cmp(get(x, z), i * n + c, get(x + 1, z), i * n);
    if (z + 1 < FIELD.tiles) cmp(get(x, z), c * n + i, get(x, z + 1), i);
  }
  report('tile borders', dp === 0 && dn === 0, `${pairs} shared vertices, max position difference ${dp}, max normal difference ${dn}`);

  let cells = 0, broken = 0;
  for (let k = 0; k < f.height.length; k++) if (f.acc[k] >= FIELD.gullyMin && f.mask[k] > .02 && f.recv[k] >= 0) { cells++; if (f.height[k] < f.height[f.recv[k]]) broken++; }
  report('gullies connected and downhill', broken === 0, `${cells} gully cells, ${broken} uphill steps`);

  let touched = 0, maxFloor = 0, peak = 0;
  for (let k = 0; k < f.height.length; k++) {
    const x = -f.half + (k % f.N) * f.step, z = -f.half + ((k / f.N) | 0) * f.step;
    if (Math.hypot(x, z) < 74) { if (f.depth[k] > 0 || shapeMask(x, z) > 0) touched++; maxFloor = Math.max(maxFloor, Math.abs(f.height[k])); }
    peak = Math.max(peak, f.height[k]);
  }
  report('plot protected', touched === 0, `no shaping within 74 units of the building; floor stays within ±${maxFloor.toFixed(2)}; highest ridge ${peak.toFixed(1)}`);

  // camera: whole scroll path plus parallax margin. The intro drops from above the protected plot, so it is not sampled.
  const p = new THREE.Vector3(), q = new THREE.Vector3(); let clear = Infinity, at = 0;
  for (let i = 0; i <= 4000; i++) {
    sampleRig(i / 4000, p, q);
    for (const s of [1, 1.18]) { const d = p.y - .5 - f.sample(p.x * s, p.z * s); if (d < clear) { clear = d; at = i / 4000; } }
  }
  report('camera clearance', clear > .5, `lowest ${clear.toFixed(2)} units above ground, at scroll ${(at * 100).toFixed(1)}% (${KEYS.length} keys, desktop and phone rigs)`);
}
process.exit(failed ? 1 : 0);
