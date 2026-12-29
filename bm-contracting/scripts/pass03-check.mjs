// Pass 03 review: shimmer, viewing angle, reversibility, cost. Needs npx vite preview --port 4180.
// PART=shimmer | angles | cost runs one part; cost should run alone.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url), PART = process.env.PART || 'all', want = (n) => PART === 'all' || PART === n;
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const OUT = new URL('../review/pass03/', import.meta.url).pathname; mkdirSync(OUT + 'frames', { recursive: true });
let bad = 0; const ok = (c, t) => { console.log((c ? 'ok    ' : 'FAIL  ') + t); if (!c) bad++; }, save = (n, o) => writeFileSync(OUT + n + '.json', JSON.stringify(o, null, 1));
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const open = async (w, h, q = '') => {
  const pg = await b.newPage({ viewport: { width: w, height: h } }); pg.on('pageerror', (e) => { console.log(e.message); bad++; });
  await pg.goto((process.env.URL || 'http://localhost:4180/') + '?p=0.78' + q); await pg.waitForFunction(() => window.__al?.state.started, { timeout: 60000 });
  await pg.evaluate(async () => { // hold the page's own loop; step it by hand
    window.requestAnimationFrame = (f) => { window.__step = f; return 0; }; while (!window.__step) await new Promise((r) => setTimeout(r, 20));
    window.__go = (p, view) => { const { state, U, world } = __al; state.unlocked = true; state.view = view; state.p = state.target = p; state.vel = 0; __step(performance.now()); if (Math.abs(state.p - p) > 1e-4) throw new Error('wrong moment'); U.uTime.value = 12; world.extras[2].visible = world.extras[3].visible = false; };
    window.__read = () => { const { renderer, scene, camera } = __al, gl = renderer.getContext(), px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4); renderer.render(scene, camera); gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
  });
  return pg;
};
// camera sets: low = close to straight on, grazing = skimming the same surface
const VIEWS = {
  facade: { p: .787, low: { pos: [0, 9, 27], tgt: [0, 9, 4], fov: 42 }, grazing: { pos: [22, 9, 14], tgt: [1, 9, 4.4], fov: 38 }, ends: [[-7, 9, 4.4], [7, 9, 4.4]], n: [0, 0, 1] },
  roof: { p: .662, low: { pos: [0, 32, 9], tgt: [0, 16, -.5], fov: 42 }, grazing: { pos: [0, 18.2, 17], tgt: [0, 16, -.5], fov: 42 }, ends: [[-6, 15.95, -.5], [6, 15.95, -.5]], n: [0, 1, 0] },
};

if (want('shimmer')) {
  // Scroll in tiny steps through each sweep. Truth = the card's light at 16 samples a pixel. Shimmer = change from step to
  // step beyond the change the true picture makes. (drift = any changing difference, so it also counts detail that was faded on purpose.)
  const rep = {};
  // laptop: a 320 x 180 window cut out of the real 1280 x 720 picture, around the reflection. small: the whole picture at 320 x 180, the worst case.
  const runs = [['laptop', 'columns', .373, .13, .12], ['laptop', 'wet roof', .662, .22, .24], ['laptop', 'new facade', .787, .70, .10], ['small', 'wet roof', .662, 0, 0], ['small', 'new facade', .787, 0, 0]];
  const pages = { laptop: await open(1280, 720), small: await open(320, 180) };
  await Promise.all(['laptop', 'small'].map(async (size) => { for (const [sz, sweep, p0, cx, cy] of runs) { if (sz !== size) continue; const pg = pages[size], name = `${sweep}, ${size}`;
    rep[name] = await pg.evaluate(([p0, cx, cy, crop]) => {
      const { U, renderer, camera } = __al, full = [innerWidth, innerHeight], a = U.uCardA.value, b = U.uCardB.value, F = 10, W = 320, H = 180, S = 4, prev = {}, acc = {};
      const light = (scale, w, filter, hw) => { renderer.setPixelRatio(scale); b.x = hw; b.w = filter; a.w = w; const px = __read(), o = new Float32Array(W * H);
        for (let y = 0; y < H * scale; y++) for (let x = 0; x < W * scale; x++) o[(y / scale | 0) * W + (x / scale | 0)] += px[(y * W * scale + x) * 4 + 1] / (scale * scale); return o; };
      for (let f = 0; f < F; f++) {
        renderer.setPixelRatio(1); renderer.setSize(...full, false); __go(p0 + f * .0004); const v = camera.view?.enabled ? { ...camera.view } : null;
        if (crop) { const b0 = v || { fullWidth: full[0], fullHeight: full[1], offsetX: 0, offsetY: 0, width: full[0], height: full[1] }; camera.setViewOffset(b0.fullWidth, b0.fullHeight, b0.offsetX + cx * b0.width, b0.offsetY + cy * b0.height, b0.width / 4, b0.height / 4); renderer.setSize(W, H, false); } const L = a.w, hw = b.x, off1 = light(1, 0, 1, hw), off4 = light(S, 0, 1, hw);
        const edge = new Uint8Array(W * H); { U.uGrey.value = 2; renderer.setPixelRatio(S); const px = __read(), lo = new Uint8Array(W * H).fill(255), hi = new Uint8Array(W * H); U.uGrey.value = 0; // plain clay: only shape shows
          for (let y = 0; y < H * S; y++) for (let x = 0; x < W * S; x++) { const i = (y / S | 0) * W + (x / S | 0), v = px[(y * W * S + x) * 4 + 1]; if (v < lo[i]) lo[i] = v; if (v > hi[i]) hi[i] = v; } for (let i = 0; i < edge.length; i++) edge[i] = hi[i] - lo[i] > 3 ? 1 : 0; }
        for (const [k, w] of [['card as built', hw], ['stress: card 20x thinner', hw / 20]]) {
          const ref = light(S, L, 0, w);
          for (const [m, fl] of [['filtered', 1], ['filter off', 0]]) {
            const on = light(1, L, fl, w), key = k + '|' + m, e = new Float32Array(W * H), r = acc[key] ??= { sum: 0, n: 0, drift: 0, jumps: 0, flat: 0, flatJumps: 0 }; e.edge = edge; e.g = new Float32Array(W * H); e.t = new Float32Array(W * H);
            for (let i = 0; i < e.length; i++) { const t = ref[i] - off4[i]; e[i] = on[i] - off1[i] - t; e.g[i] = on[i] - off1[i]; e.t[i] = t; if (prev[key] && (t > 2 || on[i] - off1[i] > 2)) { const q = prev[key], d = Math.max(0, Math.abs(e.g[i] - q.g[i]) - Math.abs(t - q.t[i])); r.drift += Math.abs(e[i] - q[i]) > 12; r.sum += d; r.n++; if (d > 12) r.jumps++; if (!edge[i] && !prev[key].edge[i]) { r.flat++; if (d > 12) r.flatJumps++; } } }
            prev[key] = e;
          }
        }
        b.x = hw; b.w = 1; a.w = L; if (v) Object.assign(camera.view, v); else camera.clearViewOffset(); camera.updateProjectionMatrix();
      }
      renderer.setPixelRatio(1); renderer.setSize(...full, false); const o = {}; for (const [key, r] of Object.entries(acc)) { const [k, m] = key.split('|'); (o[k] ??= {})[m] = { litPixels: Math.round(r.n / (F - 1)), meanJump: +(r.sum / Math.max(r.n, 1)).toFixed(2), visibleJumpPct: +(100 * r.jumps / Math.max(r.n, 1)).toFixed(2), onSurfacesPct: +(100 * r.flatJumps / Math.max(r.flat, 1)).toFixed(2), driftFromTruthPct: +(100 * r.drift / Math.max(r.n, 1)).toFixed(2), surfacePixels: Math.round(r.flat / (F - 1)) }; } return o;
    }, [p0, cx, cy, size === 'laptop']);
    console.log(name, JSON.stringify(rep[name]));
  } await pages[size].close(); })); save('shimmer', { unit: 'levels of 255 between scroll steps of 0.04%, light card only, against 16 samples per pixel', sweeps: rep });
  const built = Object.entries(rep).filter(([k]) => k.endsWith('laptop')).map(([, r]) => r['card as built']), stress = Object.values(rep).map((r) => r['stress: card 20x thinner']);
  ok(built.every((r) => r.filtered.litPixels > 200), 'the card lights something in every sweep');
  ok(built.every((r) => r.filtered.surfacePixels > 100 && r.filtered.onSurfacesPct < 5), 'as built: under 5% of lit surface pixels jump visibly between steps on a laptop-size screen (outline pixels are reported apart)');
  const roof = rep['wet roof, laptop']['card as built']; ok(roof['filter off'].onSurfacesPct > 1.3 * roof.filtered.onSurfacesPct, `control: with the filter off the wet roof shimmers more (${roof['filter off'].onSurfacesPct}% against ${roof.filtered.onSurfacesPct}%)`);
  ok(stress.some((r) => r['filter off'].meanJump > 1.3 * r.filtered.meanJump), 'control: a very thin card with the filter off shimmers clearly more');
}
// where the card must stand for its reflection to sit mid-surface, and how far it moves for the reflection to travel a quarter of the way
function aim(v, view) {
  const at = (s) => { const q = v.ends[0].map((e, i) => e + (v.ends[1][i] - e) * s), d = q.map((e, i) => e - view.pos[i]), l = Math.hypot(...d), k = d.map((e) => e / l), dn = k[0] * v.n[0] + k[1] * v.n[1] + k[2] * v.n[2], r = k.map((e, i) => e - 2 * dn * v.n[i]), z = v.n[2] ? 48 : -46; return q[0] + r[0] * (z - q[2]) / r[2]; };
  return { x0: at(.5), span: (at(.65) - at(.35)) };
}
if (want('angles')) {
  const pg = await open(900, 506), rep = {};
  for (const [name, v] of Object.entries(VIEWS)) for (const angle of ['low', 'grazing']) for (const on of [0, 1]) {
    rep[`${name}, ${angle}`] = { ...rep[`${name}, ${angle}`], ...await pg.evaluate(([v, view, on]) => { __go(v.p, view); const { U } = __al, a = U.uCardA.value; a.x = v.x0; a.w = 1.5; if (!on) { a.w = 0; const px = __read(); window.__off = px; return {}; }
      const px = __read(); let hi = 0, lit = 0, clip = 0; for (let i = 1; i < px.length; i += 4) { const d = px[i] - __off[i]; if (d >= 6) lit++; hi = Math.max(hi, d); if (px[i - 1] === 255 && px[i] === 255 && px[i + 1] === 255) clip++; } return { litPixels: lit, brightestAdded: +(hi / 255).toFixed(3), clippedPixels: clip }; }, [{ p: v.p, ...aim(v, v[angle]) }, v[angle], on]) };
    const png = await pg.evaluate(() => { const { renderer } = __al, gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = __read(), c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), im = x.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const s = ((h - 1 - y) * w + i) * 4, d = (y * w + i) * 4; for (let k = 0; k < 3; k++) { const l = px[s + k] / 255; im.data[d + k] = 255 * (l <= .0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - .055); } im.data[d + 3] = 255; } x.putImageData(im, 0, 0); return c.toDataURL().split(',')[1]; });
    writeFileSync(`${OUT}frames/${name}_${angle}_${on}.png`, Buffer.from(png, 'base64'));
  }
  // mirror law, worked out here without the shader: the strip has to be centred on the middle of the facade
  const mirror = await pg.evaluate(([v, view]) => { __go(v.p, view); const { U, camera, renderer } = __al, a = U.uCardA.value; a.x = v.x0; a.w = 0; const off = __read(); a.w = 2; const on = __read(), W = renderer.getContext().drawingBufferWidth; let s = 0, n = 0;
    for (let i = 0; i < on.length; i += 4) { const d = on[i + 1] - off[i + 1]; if (d > 14) { s += d * ((i / 4) % W); n += d; } } const q = camera.position.clone().set(0, 9, 4.4).project(camera); return { foundPx: +(s / n).toFixed(1), expectedPx: +((q.x + 1) / 2 * W).toFixed(1), width: W }; }, [{ p: VIEWS.facade.p, ...aim(VIEWS.facade, VIEWS.facade.low) }, VIEWS.facade.low]);
  // same scroll position, reached from above and from below, gives the same light
  const det = await pg.evaluate(() => { const { U } = __al, ps = [.35, .38, .4, .64, .67, .74, .78, .82], run = (l) => Object.fromEntries(l.map((p) => { __go(p); return [p, [...U.uCardA.value.toArray(), ...U.uCardB.value.toArray()].join()]; })), a = run(ps), c = run([...ps].reverse()); return ps.every((p) => a[p] === c[p]); });
  const jump = await pg.evaluate(() => { const { U } = __al; let m = 0, last = 0; for (let p = .3; p < .86; p += .001) { __al.setLightCard(p, __al.camera.position); m = Math.max(m, Math.abs(U.uCardA.value.w - last)); last = U.uCardA.value.w; } return m; });
  await pg.close(); save('angles', { note: 'card dimmed to 1.5 here so nothing clips; brightestAdded is linear light, 0 to 1', views: rep, mirror, sameForwardsAndBack: det, largestBrightnessStepPer0_1pctScroll: +jump.toFixed(3) }); console.log(rep, mirror);
  ok(Math.abs(mirror.foundPx - mirror.expectedPx) < mirror.width * .01, 'the reflection sits where a mirror would put it, within 1% of the width');
  for (const n of Object.keys(VIEWS)) ok(rep[`${n}, grazing`].brightestAdded > rep[`${n}, low`].brightestAdded, `${n}: reflection is stronger at the grazing angle`);
  ok(det, 'light depends on scroll position only: same forwards and backwards'); ok(jump < 1.2, `the card fades in and out, no pop (largest step ${jump.toFixed(2)} of 9)`);
}
if (want('cost')) {
  const pages = { before: await open(960, 540, '&pass03=0'), after: await open(960, 540) }, t = {}, info = {};
  for (let k = 0; k < 8; k++) for (const p of [.2, .38, .66, .78]) for (const n of k % 2 ? ['after', 'before'] : ['before', 'after']) { // order alternates, so warm-up favours neither
    const r = await pages[n].evaluate((p) => { __go(p); const s = []; for (let i = 0; i < 5; i++) { const a = performance.now(); __read(); s.push(performance.now() - a); } const m = __al.renderer.info; return { s: s.slice(2), calls: m.render.calls, triangles: m.render.triangles, programs: m.programs.length, textures: m.memory.textures }; }, p);
    ((t[p] ??= {})[n] ??= []).push(...r.s); (info[p] ??= {})[n] = { calls: r.calls, triangles: r.triangles, programs: r.programs, textures: r.textures };
  }
  const med = (a) => +a.sort((x, y) => x - y)[a.length >> 1].toFixed(1), rep = Object.fromEntries(Object.entries(t).map(([p, v]) => [p, { before: med(v.before), after: med(v.after), changePct: +((med(v.after) / med(v.before) - 1) * 100).toFixed(1), ...{ scene: info[p] } }]));
  save('cost', { what: 'scene pass, ms, median of 24, 960 x 540, CPU software renderer: compare columns, not GPU speed. 0.2 has no card and shows the noise floor', frames: rep }); console.table(Object.fromEntries(Object.entries(rep).map(([p, { scene, ...r }]) => [p, r]))); console.log(JSON.stringify(info));
}
await b.close(); console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
