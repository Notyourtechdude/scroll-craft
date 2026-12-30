// Pass 05 review: can the camera go through the cloud and mist cleanly? Needs npx vite preview --port 4180.
// PART=march | path | labels | cost. Run cost alone. For labels, DEVICE=desktop or phone does one screen size and WHEN=intro or scroll one half.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url), PART = process.env.PART || 'all', want = (n) => PART === 'all' || PART === n;
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const OUT = new URL('../review/pass05/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
let bad = 0; const ok = (c, t) => { console.log((c ? 'ok    ' : 'FAIL  ') + t); if (!c) bad++; }, save = (n, o) => writeFileSync(OUT + n + '.json', JSON.stringify(o, null, 1));
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), HOME = process.env.URL || 'http://localhost:4180/';
const open = async (w, h, q = '&mist=full', opt = {}) => {
  const pg = await b.newPage({ viewport: { width: w, height: h }, ...opt }); pg.on('pageerror', (e) => { console.log(e.message); bad++; }); pg.on('console', (m) => { if (m.type() === 'error') { console.log(m.text().slice(0, 600)); bad++; } });
  await pg.goto(HOME + '?p=0.5' + q); await pg.waitForFunction(() => window.__al?.state.started, { timeout: 60000 });
  await pg.evaluate(async () => { // hold the page's own loop; step it by hand
    window.requestAnimationFrame = (f) => { window.__step = f; return 0; }; while (!window.__step) await new Promise((r) => setTimeout(r, 20));
    const { state, U, world, post, renderer } = __al, m = post.mist, gl = renderer.getContext(); Object.defineProperty(U.uTime, 'value', { get: () => window.__t ?? 12, set() {} });
    window.__go = (p, view = null, T = 99) => { state.unlocked = true; state.view = view; state.fixedT = T; state.p = state.target = p; state.vel = 0; __step(performance.now()); if (Math.abs(state.p - p) > 1e-4) throw new Error('wrong moment'); world.extras[2].visible = world.extras[3].visible = false; for (const f of post.composer.passes) if (f.uniforms?.uTime) f.uniforms.uTime.value = 12; };
    window.__px = () => { const px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4); post.composer.render(0); gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
    if (!m) return;
    window.__off = (f) => { const e = m.enabled; m.enabled = false; const r = f(); m.enabled = e; return r; };
    window.__clear = () => { const d = m.rt.width * m.rt.height, a = new Uint16Array(d * 4); __px(); renderer.readRenderTargetPixels(m.rt, 0, 0, m.rt.width, m.rt.height, a); const out = new Float32Array(d); for (let i = 0; i < d; i++) { const h = a[i * 4 + 3], e = h >> 10 & 31, f = h & 1023; out[i] = e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * f / 1024; } return out; }; // light getting through, per mist pixel
    window.__brute = (f) => { // the slow, plain answer: full size, tiny even steps, no skipping, no early stop
      const q = m.march.material, s = q.fragmentShader, T = __al.TIERS, was = { ...T[m.tierName] }; let c = s; for (const [x, y] of [[', uH.y * .035)', ', 0.)'], ['(m < -.12 ? 2. : 1.)', '1.'], ['if (T < .012){ T = 0.; break; }', '']]) { if (!c.includes(x)) throw new Error('shader changed: ' + x); c = c.replace(x, y); }
      q.fragmentShader = c; q.needsUpdate = true; Object.assign(T[m.tierName], { scale: 1, max: 1e9, steps: 240 }); m.setTier(m.tierName); const r = f(); Object.assign(T[m.tierName], was); q.fragmentShader = s; q.needsUpdate = true; m.setTier(m.tierName); return r; };
    window.__diff = (x, y) => { const l = []; for (let i = 0; i < x.length; i += 4) l.push(Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2]))); const s = Float32Array.from(l).sort(), n = l.length; return { changed: l.filter((e) => e).length, mean: +(l.reduce((a, e) => a + e, 0) / n).toFixed(2), p99: s[n * .99 | 0], max: s[n - 1] }; };
  });
  return pg;
};
const IN = { pos: [-10, 8, 22], tgt: [0, 9, 0], fov: 50 }, TURN = { pos: [-10, 8, 22], tgt: [-40, 7, 4], fov: 50 }, OUTSIDE = { pos: [-12, 13, 62], tgt: [-4, 7, 0], fov: 50 };
if (want('march')) {
  const pg = await open(480, 270), rep = {};
  // 1. a wall in front of the mist hides all of it; a wall inside it shows only what is in front of the wall
  rep.wall = await pg.evaluate((view) => {
    const { scene, camera, post } = __al; __go(.725, view); let box; scene.traverse((o) => { if (o.isMesh && o.material?.uniforms && !box) box = o; }); const G = box.geometry.constructor, wall = new box.constructor(box.geometry.clone(), box.material.clone()); void G;
    const P = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), g = wall.geometry; for (const k of Object.keys(g.attributes)) g.deleteAttribute(k); g.setIndex(null); g.setAttribute('position', new (box.geometry.attributes.position.constructor)(P, 3)); g.clearGroups(); g.setDrawRange(0, Infinity);
    wall.material.vertexShader = 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }'; wall.material.fragmentShader = 'void main(){ gl_FragColor = vec4(.2, .2, .2, 1.); }'; wall.material.side = 2; wall.material.transparent = false; wall.material.depthWrite = true; wall.material.depthTest = true; wall.frustumCulled = false; scene.add(wall);
    const at = (d) => { wall.position.copy(camera.position).add(camera.getWorldDirection(camera.position.clone()).multiplyScalar(d)); wall.quaternion.copy(camera.quaternion); wall.scale.setScalar(d * 3); }, out = {};
    for (const d of [4, 12, 24, 34, 44, 56]) { at(d); const c = __clear(); out[d] = { through: +(c.reduce((a, e) => a + e, 0) / c.length).toFixed(3), changed: __diff(__px(), __off(__px)).changed }; }
    at(4); const far = post.mist.march.material, s = far.fragmentShader; far.fragmentShader = s.replace(', solidAt(vUv));', ', 1e4);'); far.needsUpdate = true; const c = __clear(); out.control = +(c.reduce((a, e) => a + e, 0) / c.length).toFixed(3); far.fragmentShader = s; far.needsUpdate = true; scene.remove(wall); return out;
  }, OUTSIDE);
  console.log('light getting past, by wall distance (m)', JSON.stringify(rep.wall)); const W = [4, 12, 24, 34, 44, 56].map((d) => rep.wall[d].through);
  ok(rep.wall[4].changed === 0 && rep.wall[4].through === 1, 'a wall in front of the mist: not one pixel of mist shows through'); ok(W.every((e, i) => !i || e <= W[i - 1] + .001) && W[5] < .95, 'the further back the wall, the more mist in front of it'); ok(rep.wall.control < .95, 'control: without the depth clamp the same wall lets mist through');
  // 2. a fast turn: nothing left over from the frame before
  rep.turn = await pg.evaluate(([a, t]) => { __go(.725, t); for (let i = 0; i < 3; i++) __px(); const still = __px(); __go(.725, a); __px(); const before = __px(); __go(.725, t); const now = __px(); const mixed = now.map((e, i) => e * .9 + before[i] * .1); return { turned: __diff(before, now), leftover: __diff(now, still), controlTenPercentHistory: __diff(mixed, still) }; }, [IN, TURN]);
  console.log('turn', JSON.stringify(rep.turn)); ok(rep.turn.leftover.changed === 0 && rep.turn.turned.mean > 5, 'first frame after a 60 degree turn is identical to a still from there (no ghost)'); ok(rep.turn.controlTenPercentHistory.changed > 1000, 'control: 10% of the old frame would be caught');
  // 3. against the slow answer
  rep.quality = {};
  for (const [n, p, view, T] of [['bank, outside', .725, OUTSIDE, 99], ['bank, inside', .725, IN, 99], ['bank, on the path', .722, null, 99], ['deck, above', 0, null, .4], ['deck, inside', 0, null, .8], ['deck, leaving', 0, null, 1.2]]) {
    const r = await pg.evaluate(([p, view, T]) => { const m = __al.post.mist; __go(p, view, T); const none = __off(__px), ref = __brute(__px), out = {}; for (const t of ['full', 'light']) { m.setTier(t); out[t] = __diff(__px(), ref); } m.setTier('full'); out.noMist = __diff(none, ref); return out; }, [p, view, T]); rep.quality[n] = r;
    console.log(n.padEnd(18), 'full', JSON.stringify(r.full), 'light', JSON.stringify(r.light), 'no mist', JSON.stringify(r.noMist));
  }
  const Q = Object.values(rep.quality); ok(Q.every((q) => q.full.mean < 3 && q.full.p99 <= 16), 'full quality: average within 3 and 99% of pixels within 16 of 255 of the slow answer'); ok(Q.every((q) => q.light.mean < 10 && q.light.mean < .3 * q.noMist.mean), 'light quality: average within 10 of 255, and it keeps over 70% of the look'); ok(Q.every((q) => q.noMist.mean > 2 * q.full.mean), 'control: no mist at all is much further away');
  await pg.close(); save('checks', rep);
}
if (want('path')) {
  const pg = await open(480, 270), rep = {};
  // 4. where the camera meets it, and that it never pops
  rep.path = await pg.evaluate(() => {
    const { camera, BANKS, post } = __al, inside = (n) => { const { c, h } = BANKS[n], q = camera.position.toArray(); return q.every((e, i) => Math.abs(e - c[i]) < h[i]); }, mean = () => { const c = __clear(); return 1 - c.reduce((a, e) => a + e, 0) / c.length; }, dive = [], scroll = [];
    for (let T = .1; T <= 3.5; T += .1) { __go(0, null, T); dive.push([+T.toFixed(2), +camera.position.y.toFixed(0), inside('deck'), +mean().toFixed(3)]); }
    for (let p = .68; p <= .7851; p += .0025) { __go(p); scroll.push([+p.toFixed(4), +camera.position.y.toFixed(1), inside('bank'), post.mist.enabled ? +mean().toFixed(3) : 0]); }
    return { dive, scroll };
  });
  const span = (l) => { const i = l.filter((e) => e[2]); return i.length ? [i[0][0], i[i.length - 1][0]] : null; }, peak = (l) => l.reduce((a, e) => e[3] > a[3] ? e : a), jump = (l) => Math.max(...l.slice(1).map((e, i) => Math.abs(e[3] - l[i][3])));
  rep.summary = { diveInside: span(rep.path.dive), divePeak: peak(rep.path.dive), diveEnd: rep.path.dive.at(-1), scrollInside: span(rep.path.scroll), scrollPeak: peak(rep.path.scroll), scrollBiggestStep: +jump(rep.path.scroll).toFixed(3) }; console.log(JSON.stringify(rep.summary, null, 1));
  ok(rep.summary.diveInside?.[0] > .1 && rep.summary.diveInside[1] < 3.4 && rep.summary.divePeak[2] && rep.summary.diveEnd[3] === 0 && rep.summary.scrollPeak[2], 'the dive goes in at the top of the deck and out of the bottom; the scroll camera is inside the bank when the mist is thickest'); ok(rep.path.scroll[0][3] === 0 && rep.path.scroll.at(-1)[3] === 0 && rep.summary.scrollBiggestStep < .12, 'the mist comes and goes with no jump along the scroll');
  rep.edges = await pg.evaluate((view) => { const m = __al.post.mist, out = {}; let a = .68; while (__go(a, view), !m.enabled) a += .0002; let z = .78; while (__go(z, view), !m.enabled) z -= .0002; for (const p of [a, z]) { __go(p, view); out[p.toFixed(4)] = __diff(__px(), __off(__px)); } __go(0, null, 3.54); out['deck, just before the flash'] = __diff(__px(), __off(__px)); return out; }, IN);
  console.log('switching on and off', JSON.stringify(rep.edges)); ok(Object.values(rep.edges).every((e) => e.max <= 2), 'at the moments it is switched on or off, no pixel moves by more than 2 of 255');
  // 5. steps down when the machine is slow, and only then; wind stops for reduced motion
  rep.budget = await pg.evaluate(() => { const m = __al.post.mist, real = performance.now, run = (ms, n) => { let t = 1e6; performance.now = () => t; const l = []; for (let i = 0; i < n; i++) { t += ms; m.update(.72, 99); l.push(m.dead ? 'off' : m.tierName); } performance.now = real; return [...new Set(l)]; }; m.adaptive = true; m.last = 1e6; const fast = run(17, 300), slow = run(80, 60), after = m.enabled; Object.assign(m, { dead: false, leaving: false, k: 1, slow: 0, adaptive: false }); m.setTier('full'); const w = (still) => [5, 90].map((t) => { window.__t = t; m.update(.72, 99, still); return m.u.uWind.value.x; }), a = w(true), z = w(false); window.__t = undefined; return { fast, slow, enabledAfter: after, windStillWhenReduced: a[0] === a[1], windMovesOtherwise: z[0] !== z[1] }; });
  console.log(JSON.stringify(rep.budget)); ok(rep.budget.fast.join() === 'full' && rep.budget.slow.join() === 'full,light,off' && !rep.budget.enabledAfter, 'at 17 ms a frame it stays full; at 80 ms it steps down to light, then off'); ok(rep.budget.windStillWhenReduced && rep.budget.windMovesOtherwise, 'the wind stops for people who ask for reduced motion');
  await pg.close(); const ph = await open(390, 844, '', { isMobile: true, hasTouch: true }), pick = await ph.evaluate(() => { __go(.72); const m = __al.post.mist; return [m.tierName, m.rt.width, m.rt.height]; }); await ph.close(); rep.phone = pick; ok(pick[0] === 'light', `phones start on light, mist picture ${pick[1]} x ${pick[2]}`);
  save('path', rep);
}
if (want('labels')) { // the real page: contrast of every visible line of text against what is really behind it
  const WHEN = process.env.WHEN || '', run = async (w, h, q) => {
    const phone = w < 500, pg = await b.newPage({ viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone }), out = {}, stop = () => pg.evaluate(() => Object.defineProperty(__al.U.uTime, 'value', { get: () => 12, set() {} }));
    const measure = async (at) => {
      const lines = await pg.evaluate(() => { const l = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const e = w.currentNode.parentElement, tx = w.currentNode.textContent.trim(); if (!tx || /SCRIPT|STYLE/.test(e.tagName)) continue; let o = 1; for (let a = e; a; a = a.parentElement) o *= +getComputedStyle(a).opacity; if (o < .95 || getComputedStyle(e).visibility !== 'visible') continue; const g = document.createRange(); g.selectNodeContents(w.currentNode); const r = g.getBoundingClientRect(); if (r.width < 4 || r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) continue; const cs = getComputedStyle(e), key = tx + '|' + l.filter((o) => o.key.startsWith(tx + '|')).length; l.push({ key, tx: tx.slice(0, 40), c: cs.color, big: parseFloat(cs.fontSize) >= 24, r: [r.left, r.top, r.width, r.height] }); } return l; });
      const st = await pg.addStyleTag({ content: '*{color:transparent!important;transition:none!important}' }), buf = await pg.screenshot(); await st.evaluate((e) => e.remove());
      out[at] = await pg.evaluate(async ([lines, u]) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const lin = (v) => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, Y = (r, g, b) => .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b); return lines.map((l) => { const n = l.c.match(/[\d.]+/g).map(Number), t = Y(...n.slice(0, 3).map((v) => l.c.startsWith('color(') ? v * 255 : v)), d = g.getImageData(...l.r.map(Math.round)).data, v = []; for (let i = 0; i < d.length; i += 16) { const y = Y(d[i], d[i + 1], d[i + 2]); v.push((Math.max(y, t) + .05) / (Math.min(y, t) + .05)); } v.sort((a, b) => a - b); return { key: l.key, tx: l.tx, big: l.big, ratio: +v[v.length * .05 | 0].toFixed(2) }; }); }, [lines, 'data:image/png;base64,' + buf.toString('base64')]);
    };
    if (WHEN !== 'scroll') { await pg.goto(HOME + '?introT=0.8' + q); await pg.waitForSelector('#enter:not([disabled])', { timeout: 60000 }); await stop(); await pg.evaluate(() => document.querySelector('#enter').click()); await pg.waitForTimeout(1200);
    for (const T of [.8, .95, 1.1, 1.3, 1.8]) { await pg.evaluate((T) => new Promise((r) => { __al.state.fixedT = T; let n = 0; (function f() { ++n > 3 ? r() : requestAnimationFrame(f); })(); }), T); await pg.waitForTimeout(250); await measure('intro ' + T + ' s'); } }
    if (WHEN !== 'intro') { await pg.goto(HOME + '?p=0.5' + q); await pg.waitForFunction(() => window.__al?.state.started, { timeout: 60000 }); await stop();
    for (const p of [.7, .715, .73, .745, .76]) { await pg.evaluate((p) => new Promise((done) => { const s = __al.state; s.unlocked = true; scrollTo(0, p * (document.documentElement.scrollHeight - innerHeight)); let n = 0; const t0 = performance.now(); (function f() { s.p = s.target = p; s.vel = 0; ++n < 6 || performance.now() - t0 < 900 ? requestAnimationFrame(f) : done(); })(); }), p); await measure('scroll ' + p); } }
    await pg.close(); return out;
  };
  const rep = {}; for (const [n, w, h] of [['desktop', 1280, 720], ['phone', 390, 844]]) if (!process.env.DEVICE || process.env.DEVICE === n) {
    const [B, A] = await Promise.all([run(w, h, '&pass05=0'), run(w, h, n === 'phone' ? '&mist=light' : '&mist=full')]); rep[n] = [];
    for (const p in A) for (const a of A[p]) { const x = B[p].find((o) => o.key === a.key); if (x) rep[n].push({ at: p, text: a.tx, before: x.ratio, after: a.ratio, needs: a.big ? 3 : 4.5 }); }
  }
  const all = Object.entries(rep).flatMap(([d, l]) => l.map((o) => ({ d, ...o }))); for (const n in rep) save('labels-' + n + (WHEN && '-' + WHEN), rep[n]);
  console.table(all.slice().sort((x, y) => x.after / x.needs - y.after / y.needs).slice(0, 8)); console.table(all.filter((o) => o.at.startsWith('intro'))); 
  ok(all.length > (WHEN === 'intro' ? 6 : 40) * Object.keys(rep).length && (WHEN === 'scroll' || all.some((o) => o.text === 'Finding the building')), `${all.length} pieces of text measured`); ok(all.every((o) => o.after >= o.needs || o.after >= .97 * o.before), 'the cloud and mist push no line of text below the readable contrast limit');
}
if (want('cost')) {
  const pages = { off: await open(640, 360, '&pass05=0'), light: await open(640, 360, '&mist=light'), full: await open(640, 360, '&mist=full') }, order = ['off', 'light', 'full'], t = {}; const F = { 'hero, no mist here': [.09, 99], 'columns, no mist here': [.31, 99], 'mist after rain': [.722, 99], 'dive, in the deck': [0, .8] };
  for (let k = 0; k < 8; k++) for (const f in F) for (const n of k % 2 ? order.slice().reverse() : order) ((t[f] ??= {})[n] ??= []).push(...await pages[n].evaluate(([p, T]) => { __go(p, null, T); const s = []; for (let i = 0; i < 4; i++) { const a = performance.now(); __px(); s.push(performance.now() - a); } return s.slice(1); }, F[f]));
  const low = (a) => +a.sort((x, y) => x - y)[a.length >> 2].toFixed(1), rep = Object.fromEntries(Object.entries(t).map(([f, v]) => { const o = low(v.off), l = low(v.light), u = low(v.full); return [f, { off: o, light: l, full: u, lightPct: +((l / o - 1) * 100).toFixed(1), fullPct: +((u / o - 1) * 100).toFixed(1) }]; }));
  const idle = ['hero, no mist here', 'columns, no mist here'], noise = Math.max(...idle.map((f) => Math.abs(rep[f].fullPct - rep[f].lightPct))); // light and full run the same code where there is no mist, so their gap is measuring noise
  save('cost', { what: 'whole frame, ms, lower quartile of 24, 640 x 360, CPU software renderer: compare columns, not GPU speed', noisePct: +noise.toFixed(1), frames: rep }); console.table(rep); console.log('measuring noise, %', noise.toFixed(1)); ok(idle.every((f) => Math.min(rep[f].fullPct, rep[f].lightPct) < 5), 'where there is no mist, the frame costs the same as before (within 5%)');
}
await b.close(); console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
