// Pass 02 cost and texture memory (npx vite preview --port 4180 first). Estimates and measurements are kept apart.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const OUT = new URL('../review/pass02/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pages = {};
for (const [name, q] of [['before', '&pass02=0'], ['after', '']]) {
  const pg = pages[name] = await b.newPage({ viewport: { width: 960, height: 540 } });
  await pg.addInitScript(() => { // record what is really handed to the driver
    const P = WebGL2RenderingContext.prototype, up = window.__up = [], a = P.texStorage3D, c = P.texSubImage3D;
    P.texStorage3D = function (t, levels, fmt, w, h, d) { up.push({ call: 'texStorage3D', levels, rgba8: fmt === this.RGBA8, w, h, d }); return a.apply(this, arguments); };
    P.texSubImage3D = function (...x) { const px = x[10]; if (px?.byteLength) up.push({ call: 'texSubImage3D', bytes: px.byteLength }); return c.apply(this, x); };
  });
  await pg.goto((process.env.URL || 'http://localhost:4180/') + '?p=0.3' + q); await pg.waitForFunction(() => window.__al?.state.started, { timeout: 60000 });
}
// alternate the two pages so drift in the machine hits both alike
const ms = { before: {}, after: {} }, info = {};
for (const p of [.09, .37, .47, .66, .78]) for (let round = 0; round < 3; round++) for (const name of ['before', 'after']) {
  const r = await pages[name].evaluate(async (p) => {
    const { state, renderer, scene, camera } = window.__al, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    if (!window.__step) { // hold the page's own loop and step it by hand, so nothing else renders while timing
      window.requestAnimationFrame = (f) => { window.__step = f; return 0; }; while (!window.__step) await wait(20);
    }
    state.unlocked = true; state.p = state.target = p; state.vel = 0; window.__step(performance.now()); const at = state.p;
    const gl = renderer.getContext(), px = new Uint8Array(4), t = [];
    renderer.info.autoReset = true;
    for (let i = 0; i < 4; i++) { const s = performance.now(); renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - s); }
    return { at, t: t.slice(1), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, programs: renderer.info.programs.length };
  }, p);
  if (Math.abs(r.at - p) > 1e-4) throw new Error(`asked for ${p}, page was at ${r.at}`);
  (ms[name][p] ??= []).push(...r.t); (info[name] ??= {})[p] = { calls: r.calls, triangles: r.tris, programs: r.programs };
}
const med = (a) => +a.sort((x, y) => x - y)[a.length >> 1].toFixed(1), up = await pages.after.evaluate(() => window.__up), upBefore = await pages.before.evaluate(() => window.__up); await b.close();
const px = 256 * 256 * 4 * 4;
const report = {
  estimate: { what: 'computed from dimensions: 256 x 256, 4 layers, RGBA8, full mip chain', baseLevelBytes: px, withMipsBytes: Array.from({ length: 9 }, (_, i) => (256 >> i) ** 2 * 16).reduce((x, y) => x + y), note: 'driver padding and alignment not included' },
  measured: { what: 'WebGL calls recorded in the running page; WebGL cannot report real GPU memory', allocation: up.filter((u) => u.call === 'texStorage3D' && u.d === 4), uploadedBytes: up.filter((u) => u.call === 'texSubImage3D').reduce((s, u) => s + u.bytes, 0), beforeUploads: upBefore.filter((u) => u.bytes).length },
  frame: { what: 'scene pass only, ms, median of 9, 960 x 540, CPU software renderer: compare the two columns, do not read them as GPU speed', ...Object.fromEntries(Object.keys(ms.before).map((p) => [p, { before: med(ms.before[p]), after: med(ms.after[p]) }])) },
  scene: info,
};
writeFileSync(OUT + 'cost.json', JSON.stringify(report, null, 1)); console.log(JSON.stringify(report, null, 1));
