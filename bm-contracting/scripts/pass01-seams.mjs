// Moving seam check for Pass 01. Needs a running preview and Playwright:
//   npx vite preview --port 4180   then   node scripts/pass01-seams.mjs
// Renders the tiled terrain and one unbroken reference mesh of the same field at every step of a
// low camera sweep that crosses tile borders, and compares the two pixel by pixel. Two control runs
// damage one tile (raised 0.3 units; normals tilted about 3 degrees) to prove a real seam is caught.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const OUT = new URL('../review/pass01/', import.meta.url).pathname; mkdirSync(OUT + 'frames', { recursive: true });
const FRAMES = 24, W = 960, H = 420;
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const pg = await b.newPage({ viewport: { width: W, height: H } });
await pg.goto((process.env.URL || 'http://localhost:4180/') + '?p=0.45&grey=2');
await pg.waitForFunction(() => window.__al?.state.started, { timeout: 60000 });
const res = await pg.evaluate(async ({ FRAMES, W, H }) => {
  const { world, renderer, scene, state } = window.__al, T = world.terrain, gl = renderer.getContext();
  const cam = window.__al.camera.clone(); cam.clearViewOffset(); cam.aspect = W / H; cam.fov = 58; cam.updateProjectionMatrix();
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.setRenderTarget(null);
  const shown = scene.children.filter((o) => o.visible); shown.forEach((o) => { o.visible = o === T.group || !!o.getObjectById?.(T.group.id); });
  const grab = () => { renderer.render(scene, cam); const a = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, a); return a; };
  const diff = (a, c) => { let n = 0, max = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - c[i]), Math.abs(a[i + 1] - c[i + 1]), Math.abs(a[i + 2] - c[i + 2])); if (d) n++; if (d > max) max = d; } return { n, max }; };
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d');
  const png = (a) => { const im = cx.createImageData(W, H); for (let y = 0; y < H; y++) im.data.set(a.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); cx.putImageData(im, 0, 0); return cv.toDataURL('image/png'); };
  const rows = [], imgs = []; let tile = null;
  T.group.traverse((o) => { if (o.isMesh && !o.userData.reference && o.visible) { const q = o.geometry.boundingSphere?.center; if (q && (!tile || Math.hypot(q.x - 108, q.z + 36) < tile.d)) tile = { o, d: Math.hypot(q.x - 108, q.z + 36) }; } });
  const P = tile.o.geometry.attributes.position, Q = tile.o.geometry.attributes.aN, keep = new Map([[P, P.array.slice()], [Q, Q.array.slice()]]);
  const edit = (at, c, by) => { for (let i = c; i < at.array.length; i += at.itemSize) at.array[i] += by; at.needsUpdate = true; };
  const restore = (at) => { at.array.set(keep.get(at)); at.needsUpdate = true; };
  for (let f = 0; f < FRAMES; f++) {
    const t = f / (FRAMES - 1), x = 40 + 130 * t, z = 120 - 230 * t;
    cam.position.set(x, T.sample(x, z) + 9 + 14 * t, z); cam.lookAt(x + 60, 26, z - 90); cam.updateMatrixWorld();
    T.setMonolithic(false); const a = grab(), calls = renderer.info.render.calls; const again = diff(a, grab());
    T.setMonolithic(true); const m = grab();
    T.setMonolithic(false);
    edit(P, 1, .3); const lifted = grab(); restore(P);
    edit(Q, 0, 1700); const tilted = grab(); restore(Q);
    rows.push({ f, calls, repeat: again.n, seam: diff(a, m), control: diff(a, lifted), normals: diff(a, tilted) }); imgs.push(png(a));
  }
  return { rows, imgs };
}, { FRAMES, W, H });
res.imgs.forEach((s, i) => writeFileSync(`${OUT}frames/${String(i).padStart(2, '0')}.png`, Buffer.from(s.split(',')[1], 'base64')));
await b.close();
const sum = (k) => res.rows.reduce((a, r) => a + r[k].n, 0), max = (k) => Math.max(...res.rows.map((r) => r[k].max));
const out = { frames: FRAMES, size: [W, H], repeatNoise: res.rows.reduce((a, r) => a + r.repeat, 0), tiledVsOneMesh: { pixels: sum('seam'), maxStep: max('seam') }, controlRaisedTile: { pixels: sum('control'), maxStep: max('control'), framesCaught: res.rows.filter((r) => r.control.n).length }, controlTiltedNormals: { pixels: sum('normals'), maxStep: max('normals'), framesCaught: res.rows.filter((r) => r.normals.n).length }, drawCalls: [Math.min(...res.rows.map((r) => r.calls)), Math.max(...res.rows.map((r) => r.calls))] };
if (!out.controlRaisedTile.framesCaught || !out.controlTiltedNormals.framesCaught) { console.error('controls not caught: this check proves nothing'); process.exitCode = 1; }
if (out.tiledVsOneMesh.pixels) process.exitCode = 1;
writeFileSync(OUT + 'seams.json', JSON.stringify(out, null, 2)); console.log(out);
