// Geometry cost before and after Pass 01, read from the running page (npx vite preview --port 4180).
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const OUT = new URL('../review/pass01/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const result = {};
for (const [name, q, vp] of [['before', '&pass01=0', [1280, 720]], ['after', '', [1280, 720]], ['afterPhone', '', [390, 844]]]) {
  const pg = await b.newPage({ viewport: { width: vp[0], height: vp[1] } });
  await pg.goto((process.env.URL || 'http://localhost:4180/') + '?p=0.45&grey=2' + q);
  await pg.waitForFunction(() => window.__al?.state.started, { timeout: 60000 });
  result[name] = await pg.evaluate(async () => {
    const { world, renderer, scene, state, camera } = window.__al, T = world.terrain, calls = [], tris = [];
    const others = []; scene.traverse((o) => { if (o.isMesh || o.isPoints || o.isLineSegments) { let k = o, mine = false; while (k) { if (k === T.group) mine = true; k = k.parent; } if (!mine) others.push(o); } });
    for (let i = 0; i <= 20; i++) { // visible terrain only, along the real camera path
      state.p = state.target = i / 20; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const was = others.map((o) => o.visible); others.forEach((o) => { o.visible = false; });
      renderer.render(scene, camera); calls.push(renderer.info.render.calls); tris.push(renderer.info.render.triangles);
      others.forEach((o, j) => { o.visible = was[j]; });
    }
    const avg = (a) => Math.round(a.reduce((x, y) => x + y) / a.length);
    return { ...T.stats, drawCalls: { min: Math.min(...calls), avg: avg(calls), max: Math.max(...calls) }, trianglesSubmitted: { min: Math.min(...tris), avg: avg(tris), max: Math.max(...tris) } };
  });
  await pg.close();
}
await b.close(); writeFileSync(OUT + 'cost.json', JSON.stringify(result, null, 2)); console.log(JSON.stringify(result, null, 1));
