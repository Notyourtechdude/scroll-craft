// Pass 04 review: does the haze follow its law, meet the sky, and leave the foreground alone? Needs npx vite preview --port 4180.
// PART=look | labels | cost. Run cost alone. For labels, DEVICE=desktop or phone does one screen size.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url), PART = process.env.PART || 'all', want = (n) => PART === 'all' || PART === n;
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const OUT = new URL('../review/pass04/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
let bad = 0; const ok = (c, t) => { console.log((c ? 'ok    ' : 'FAIL  ') + t); if (!c) bad++; }, save = (n, o) => writeFileSync(OUT + n + '.json', JSON.stringify(o, null, 1));
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const open = async (w, h, q = '') => {
  const pg = await b.newPage({ viewport: { width: w, height: h } }); pg.on('pageerror', (e) => { console.log(e.message); bad++; });
  await pg.goto((process.env.URL || 'http://localhost:4180/') + '?p=0.5' + q); await pg.waitForFunction(() => window.__al?.state.started, { timeout: 60000 });
  await pg.evaluate(async () => { // hold the page's own loop; step it by hand
    window.requestAnimationFrame = (f) => { window.__step = f; return 0; }; while (!window.__step) await new Promise((r) => setTimeout(r, 20));
    window.__go = (p, view) => { const { state, U, world } = __al; state.unlocked = true; state.view = view; state.p = state.target = p; state.vel = 0; __step(performance.now()); if (Math.abs(state.p - p) > 1e-4) throw new Error('wrong moment'); U.uTime.value = 12; world.extras[2].visible = world.extras[3].visible = false; };
    window.__read = () => { const { renderer, scene, camera } = __al, gl = renderer.getContext(), px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4); renderer.render(scene, camera); gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
    const leaves = () => { const l = []; __al.scene.traverse((o) => { if (o.isMesh || o.isLine || o.isPoints) l.push(o); }); return l; };
    window.__only = (keep, f) => { const l = leaves(), was = l.map((o) => o.visible); l.forEach((o) => { o.visible = o.visible && keep(o); }); const r = f(); l.forEach((o, i) => { o.visible = was[i]; }); return r; };
    const isSky = (o) => !!o.material?.fragmentShader?.includes('varying vec3 vDir'); window.__sky = (f) => __only(isSky, f);
    window.__clearSky = (f) => { const m = leaves().find(isSky).material, src = m.fragmentShader, cut = src.replace('if (h > .02){', 'if (false){'); if (cut === src) throw new Error('cloud layer not found'); m.fragmentShader = cut; m.needsUpdate = true; const r = __sky(f); m.fragmentShader = src; m.needsUpdate = true; return r; };
  });
  return pg;
};
const SUN = { pos: [-45, 14, -60], tgt: [60, 22, 45], fov: 50 }, AWAY = { pos: [30, 14, 60], tgt: [-20, 14, -60], fov: 50 };
if (want('look')) {
  const before = await open(480, 270, '&pass04=0'), after = await open(480, 270), rep = {};
  // 1. the law, worked out here a second time: light surviving to points on the ground at known distances
  rep.law = await after.evaluate((views) => {
    const out = []; for (const view of views) {
    __go(.5, view); const { U, camera, world } = __al, W = innerWidth, H = innerHeight, sample = world.terrain?.sample || world.sample, A = U.uAir.value, M = U.uAirMix.value, x0 = A.x; land = new Set(); world.terrain.group.traverse((o) => land.add(o));
    const [c, bare, air] = __only((o) => land.has(o), () => [x0, 0, 1e5].map((x) => { A.x = x; return __read(); })); A.x = x0;
    const cam = camera.position, v = cam.clone();
    for (let r = 9; r < 420; r += r < 60 ? 3 : 6) for (let k = -20; k <= 20; k++) {
      const f = camera.getWorldDirection(v.clone()), a = Math.atan2(f.x, f.z) + k * .02, x = cam.x + Math.sin(a) * r, z = cam.z + Math.cos(a) * r; if (Math.max(Math.abs(x), Math.abs(z)) > 340) continue;
      const y = sample(x, z), s = v.clone().set(x, y, z), n = s.clone().project(camera); if (Math.abs(n.x) > .97 || Math.abs(n.y) > .97) continue;
      let seen = true; for (let t = .05; t < .985; t += .01) if (cam.y + (y - cam.y) * t < sample(cam.x + (x - cam.x) * t, cam.z + (z - cam.z) * t) + .02) { seen = false; break; } if (!seen) continue;
      const i = ((((n.y + 1) / 2 * H) | 0) * W + (((n.x + 1) / 2 * W) | 0)) * 4, d = s.distanceTo(cam), q = (L) => { const u = L - A.y; return .5 * (u + Math.hypot(u, A.w)); };
      let thin = 0; for (let j = 0; j < 200; j++) thin += Math.exp(-(cam.y + (y - cam.y) * (j + .5) / 200) / A.z) / 200; // summed in steps, not by formula
      ['x', 'y', 'z'].forEach((ch, e) => { const span = bare[i + e] - air[i + e]; if (Math.abs(span) > 45) out.push([d, (c[i + e] - air[i + e]) / span, Math.exp(-M[ch] * x0 * (q(d) - q(0)) * thin)]); });
    } }
    const bin = {}; for (const [d, m, t] of out) { const o = bin[d < 60 ? 'near, under 60 m' : d < 180 ? 'middle, 60 to 180 m' : 'distant, over 180 m'] ??= { n: 0, measured: 0, expected: 0, err: [] }; o.n++; o.measured += m; o.expected += t; o.err.push(Math.abs(m - t)); }
    for (const o of Object.values(bin)) { o.measured = +(o.measured / o.n).toFixed(3); o.expected = +(o.expected / o.n).toFixed(3); o.medianError = +o.err.sort((x, y) => x - y)[o.n >> 1].toFixed(3); delete o.err; } return bin;
  }, [{ pos: [-60, 40, 80], tgt: [60, 5, -120], fov: 55 }, { pos: [20, 9, 60], tgt: [10, 0, 20], fov: 55 }]);
  console.table(rep.law); const L = Object.values(rep.law);
  ok(L.length === 3 && L.every((o) => o.n > 20 && o.medianError < .04), 'near, middle and distant ground lose light as the formula says (median error under 0.04)');
  const keep = ['near, under 60 m', 'middle, 60 to 180 m', 'distant, over 180 m'].map((k) => rep.law[k]?.measured); ok(keep[0] > keep[1] && keep[1] > keep[2] && keep[0] > .9, `light kept: near ${keep[0]}, middle ${keep[1]}, distant ${keep[2]}`);
  // 2. seam: thicken the haze until only its colour is left; land must turn into the sky behind it
  rep.seam = {};
  for (const [when, p] of [['dawn', .14], ['noon', .5], ['late', .79]]) for (const [dir, view] of [['towards sun', SUN], ['away', AWAY]]) for (const [n, pg] of [['before', before], ['after', after]]) (rep.seam[`${when}, ${dir}`] ??= {})[n] = await pg.evaluate(([p, view]) => {
    __go(p, view); const { U } = __al, W = innerWidth, H = innerHeight, solid = (o) => !o.isLine, a0 = U.uAir.value.x, d0 = U.uFogDen.value; const real = __only(solid, __read); U.uAir.value.x = 1e5; U.uFogDen.value = 1e3; const full = __only(solid, __read); U.uAir.value.x = a0; U.uFogDen.value = d0; const sky = __sky(__read), clear = __clearSky(__read);
    // skyline: lowest sky pixel in each column, found where the ordinary picture is exactly the sky
    let sum = 0, bare = 0, worst = 0, n = 0, step = 0; for (let x = 0; x < W; x++) { let y = H - 1; while (y > 0) { const i = (y * W + x) * 4; if (Math.abs(real[i] - sky[i]) + Math.abs(real[i + 1] - sky[i + 1]) + Math.abs(real[i + 2] - sky[i + 2]) > 3) break; y--; } if (y < 3 || y > H - 3) continue; const i = ((y - 1) * W + x) * 4; let e = 0, s = 0, c = 0; for (let k = 0; k < 3; k++) { e = Math.max(e, Math.abs(full[i + k] - sky[i + k])); s = Math.max(s, Math.abs(real[i + k] - sky[i + k])); c = Math.max(c, Math.abs(full[i + k] - clear[i + k])); } sum += e; step += s; bare += c; worst = Math.max(worst, c); n++; }
    return { columns: n, hazeVsSky: +(sum / n).toFixed(1), hazeVsCloudlessSky: +(bare / n).toFixed(1), worstCloudless: worst, stepAtSkyline: +(step / n).toFixed(1) };
  }, [p, view]);
  for (const [k, v] of Object.entries(rep.seam)) console.log(k.padEnd(20), 'before', JSON.stringify(v.before), 'after', JSON.stringify(v.after));
  const S = Object.entries(rep.seam); ok(S.every(([, v]) => v.after.columns > 100 && v.after.hazeVsCloudlessSky < 6), 'haze colour meets the sky at the skyline in all six views (clouds aside, average under 6 of 255)');
  ok(S.filter(([k]) => k.includes('towards')).every(([, v]) => v.before.hazeVsCloudlessSky > 2 * v.after.hazeVsCloudlessSky && v.before.hazeVsCloudlessSky > 6), 'control: the old single-colour fog fails the same test towards the sun');
  // 3. sky untouched, so it is not fogged twice; foreground keeps its blacks, contrast and brand colours
  rep.sky = {}; rep.front = {}; const get = (pg, p, view, sky) => pg.evaluate(([p, view, sky]) => { __go(p, view); return Array.from(sky ? __sky(__read) : __read()); }, [p, view, sky]);
  for (const p of [.02, .14, .5, .66, .79, .87]) { const [x, y] = await Promise.all([get(before, p, SUN, 1), get(after, p, SUN, 1)]); rep.sky[p] = Math.max(...x.map((e, i) => Math.abs(e - y[i])).reduce((m, e) => [Math.max(m[0], e)], [0])); }
  ok(Object.values(rep.sky).every((e) => e <= 1), 'the sky itself is unchanged at six times of day (no second layer of fog)');
  for (const [n, p, view] of [['columns', .31], ['wet roof', .65], ['painted facade', .8, { pos: [0, 9, 34], tgt: [0, 9, 0], fov: 30 }], ['night hero', .03, { pos: [0, 9, 34], tgt: [0, 9, 0], fov: 30 }]]) {
    const [x, y] = await Promise.all([get(before, p, view), get(after, p, view)]), W = 480, stat = (px) => { const l = []; for (let j = 60; j < 200; j++) for (let i = 180; i < 300; i++) { const k = (j * W + i) * 4; l.push(.2126 * px[k] + .7152 * px[k + 1] + .0722 * px[k + 2]); } l.sort((a, b) => a - b); return { black: l[l.length * .02 | 0], white: l[l.length * .98 | 0] }; }, B = stat(x), A = stat(y);
    rep.front[n] = { blackBefore: +B.black.toFixed(1), blackAfter: +A.black.toFixed(1), rangeBefore: +(B.white - B.black).toFixed(1), rangeAfter: +(A.white - A.black).toFixed(1) };
  }
  console.table(rep.front); const F = Object.values(rep.front); ok(F.every((f) => f.blackAfter - f.blackBefore < 3), 'foreground blacks lift by under 3 of 255'); ok(F.every((f) => f.rangeAfter > .95 * f.rangeBefore), 'foreground contrast stays above 95%');
  await before.close(); await after.close(); save('checks', rep);
}
if (want('labels')) { // the real page: contrast of every visible line of text against what is really behind it
  const sharp = async (pg, buf) => pg.evaluate(async (u) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); window.__shot = g; }, 'data:image/png;base64,' + buf.toString('base64'));
  const run = async (w, h, q) => {
    const pg = await b.newPage({ viewport: { width: w, height: h } }), out = {}; await pg.goto((process.env.URL || 'http://localhost:4180/') + '?p=0.5' + q); await pg.waitForFunction(() => window.__al?.state.started, { timeout: 60000 }); await pg.evaluate(() => Object.defineProperty(__al.U.uTime, 'value', { get: () => 12, set() {} })); // one moment for both, or pulsing beams and rain decide the result
    for (const p of [.03, .14, .31, .5, .66, .78, .89]) {
      const lines = await pg.evaluate((p) => new Promise((done) => { const s = __al.state; s.unlocked = true; scrollTo(0, p * (document.documentElement.scrollHeight - innerHeight)); let n = 0; const t0 = performance.now(); (function f() { s.p = s.target = p; s.vel = 0; if (++n < 6 || performance.now() - t0 < 900) return requestAnimationFrame(f);
        const l = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const e = w.currentNode.parentElement, tx = w.currentNode.textContent.trim(); if (!tx || /SCRIPT|STYLE/.test(e.tagName)) continue; let o = 1; for (let a = e; a; a = a.parentElement) o *= +getComputedStyle(a).opacity; if (o < .95 || getComputedStyle(e).visibility !== 'visible') continue; const g = document.createRange(); g.selectNodeContents(w.currentNode); const r = g.getBoundingClientRect(); if (r.width < 4 || r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) continue; const cs = getComputedStyle(e), key = tx + '|' + l.filter((o) => o.key.startsWith(tx + '|')).length; l.push({ key, tx: tx.slice(0, 40), c: cs.color, big: parseFloat(cs.fontSize) >= 24, r: [r.left, r.top, r.width, r.height] }); } done(l); })(); }), p);
      const st = await pg.addStyleTag({ content: '*{color:transparent!important;transition:none!important}' }); const buf = await pg.screenshot(); await st.evaluate((e) => e.remove()); await sharp(pg, buf);
      out[p] = await pg.evaluate((lines) => { const lin = (v) => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, Y = (r, g, b) => .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b); return lines.map((l) => { const n = l.c.match(/[\d.]+/g).map(Number), t = Y(...n.slice(0, 3).map((v) => l.c.startsWith('color(') ? v * 255 : v)), d = __shot.getImageData(...l.r.map(Math.round)).data, v = []; for (let i = 0; i < d.length; i += 16) { const y = Y(d[i], d[i + 1], d[i + 2]); v.push((Math.max(y, t) + .05) / (Math.min(y, t) + .05)); } v.sort((a, b) => a - b); return { key: l.key, tx: l.tx, big: l.big, ratio: +v[v.length * .05 | 0].toFixed(2) }; }); }, lines);
    } await pg.close(); return out;
  };
  const rep = {}; for (const [n, w, h] of [['desktop', 1280, 720], ['phone', 390, 844]]) if (!process.env.DEVICE || process.env.DEVICE === n) {
    const [B, A] = await Promise.all([run(w, h, '&pass04=0'), run(w, h, '')]); rep[n] = [];
    for (const p in A) for (const a of A[p]) { const x = B[p].find((o) => o.key === a.key); if (x) rep[n].push({ p: +p, text: a.tx, before: x.ratio, after: a.ratio, needs: a.big ? 3 : 4.5 }); }
  }
  const all = Object.entries(rep).flatMap(([d, l]) => l.map((o) => ({ d, ...o }))); for (const n in rep) save('labels-' + n, rep[n]);
  console.table(all.slice().sort((x, y) => x.after / x.needs - y.after / y.needs).slice(0, 8)); console.table(all.slice().sort((x, y) => x.after / x.before - y.after / y.before).slice(0, 5));
  ok(all.length > 60 * Object.keys(rep).length, `${all.length} pieces of text measured`); ok(all.every((o) => o.after >= o.needs || o.after >= .97 * o.before), 'the haze pushes no line of text below the readable contrast limit');
}
if (want('cost')) {
  const pages = { before: await open(960, 540, '&pass04=0'), after: await open(960, 540) }, t = {}, info = {};
  for (let k = 0; k < 8; k++) for (const p of [.09, .31, .66, .79]) for (const n of k % 2 ? ['after', 'before'] : ['before', 'after']) { // order alternates, so warm-up favours neither
    const r = await pages[n].evaluate((p) => { __go(p); const s = []; for (let i = 0; i < 5; i++) { const a = performance.now(); __read(); s.push(performance.now() - a); } const m = __al.renderer.info; return { s: s.slice(2), i: [m.render.calls, m.render.triangles, m.memory.textures].join(' / ') }; }, p);
    ((t[p] ??= {})[n] ??= []).push(...r.s); (info[p] ??= {})[n] = r.i;
  }
  const med = (a) => +a.sort((x, y) => x - y)[a.length >> 1].toFixed(1), rep = Object.fromEntries(Object.entries(t).map(([p, v]) => [p, { before: med(v.before), after: med(v.after), changePct: +((med(v.after) / med(v.before) - 1) * 100).toFixed(1), sameCallsTrianglesTextures: info[p].before === info[p].after }]));
  save('cost', { what: 'scene pass, ms, median of 24, 960 x 540, CPU software renderer: compare columns, not GPU speed', frames: rep }); console.table(rep); ok(Object.values(rep).every((r) => r.sameCallsTrianglesTextures), 'no extra draw calls, triangles or textures');
}
await b.close(); console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
