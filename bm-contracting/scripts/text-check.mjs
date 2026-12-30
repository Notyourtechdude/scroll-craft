// Is every line of text readable against what is really behind it, all the way down the page? Needs npx vite preview --port 4180.
// DEVICE=desktop|tablet|phone does one screen, HALF=1|2 one half of the page. Limits: 4.5, or 3 for large type (WCAG AA).
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url), OUT = new URL('../review/text/', import.meta.url).pathname, HALF = process.env.HALF || ''; mkdirSync(OUT, { recursive: true });
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const HOME = process.env.URL || 'http://localhost:4180/', SCREENS = { desktop: [1280, 720], tablet: [1024, 768], phone: [390, 844] };
const all = [.03, .05, .09, .13, .15, .17, .21, .25, .29, .31, .33, .36, .43, .46, .49, .5, .52, .57, .6, .63, .66, .69, .74, .76, .78, .8, .87, .89, .91, .97, 1], stops = all.filter((_, i) => !HALF || (HALF === '1') === i < all.length / 2);
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let bad = 0, n = 0;
for (const [dev, [w, h]] of Object.entries(SCREENS)) if (!process.env.DEVICE || process.env.DEVICE === dev) {
  const touch = dev !== 'desktop', pg = await b.newPage({ viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch }), rep = [];
  await pg.goto(HOME + '?p=0.5&mist=' + (dev === 'phone' ? 'light' : 'full')); await pg.waitForFunction(() => window.__al?.state.started, null, { timeout: 60000 });
  await pg.evaluate(async () => { // step the page's own clock, so the same moment is measured every time
    const Q = []; window.requestAnimationFrame = (f) => Q.push(f); while (!Q.length) await new Promise((r) => setTimeout(r, 20)); let now = performance.now() + 1e3, show = true; performance.now = () => now; const { state, U, post } = __al, draw = post.composer.render; post.composer.render = function (d) { if (show) draw.call(this, d); }; state.unlocked = true;
    const tick = (ms) => { now += ms; for (const f of Q.splice(0)) f(now); }; window.__to = (p, goal) => { scrollTo(0, p * (document.documentElement.scrollHeight - innerHeight)); for (const [k, v] of [['p', p], ['target', p], ['vel', 0]]) Object.defineProperty(state, k, { configurable: true, get: () => v, set() {} }); show = false; if (U.uTime.value > goal) throw new Error('page ran too long'); while (goal - U.uTime.value > 1e-9) tick(Math.min(.05, goal - U.uTime.value) * 1000); show = true; tick(0); };
  });
  for (const p of stops) {
    await pg.evaluate(([p, g]) => __to(p, g), [p, 60 + 3 * all.indexOf(p)]); await pg.waitForTimeout(700);
    const lines = await pg.evaluate(() => { const l = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const e = w.currentNode.parentElement, tx = w.currentNode.textContent.trim(); if (!tx || /SCRIPT|STYLE/.test(e.tagName)) continue; let o = 1; for (let a = e; a; a = a.parentElement) o *= +getComputedStyle(a).opacity; if (o < .95 || getComputedStyle(e).visibility !== 'visible') continue; const g = document.createRange(); g.selectNodeContents(w.currentNode); const cs = getComputedStyle(e); for (const r of g.getClientRects()) if (r.width > 4 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth) l.push({ tx: tx.slice(0, 40), c: cs.color, big: parseFloat(cs.fontSize) >= 24, r: [r.left, r.top, r.width, r.height] }); } return l; });
    const st = await pg.addStyleTag({ content: '*{color:transparent!important;transition:none!important}' }), buf = await pg.screenshot(); await st.evaluate((e) => e.remove());
    rep.push(...(await pg.evaluate(async ([lines, u]) => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const lin = (v) => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, Y = (r, g, b) => .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b); return lines.map((l) => { const n = l.c.match(/[\d.]+/g).map(Number), t = Y(...n.slice(0, 3).map((v) => l.c.startsWith('color(') ? v * 255 : v)), d = g.getImageData(...l.r.map(Math.round)).data, v = []; for (let i = 0; i < d.length; i += 4) { const y = Y(d[i], d[i + 1], d[i + 2]); v.push((Math.max(y, t) + .05) / (Math.min(y, t) + .05)); } v.sort((a, b) => a - b); return { text: l.tx, needs: l.big ? 3 : 4.5, contrast: +v[v.length * .05 | 0].toFixed(2) }; }); }, [lines, 'data:image/png;base64,' + buf.toString('base64')])).map((o) => ({ at: p, ...o })));
  }
  await pg.close(); const weak = rep.filter((o) => o.contrast < o.needs); n += rep.length; bad += weak.length; writeFileSync(OUT + dev + (HALF && '-' + HALF) + '.json', JSON.stringify(rep, null, 1)); if (weak.length) console.table(weak.map((o) => ({ screen: dev, ...o })));
}
await b.close(); console.log(bad ? `FAIL  ${bad} of ${n} lines too weak` : `ok    all ${n} lines readable`); process.exit(bad ? 1 : 0);
