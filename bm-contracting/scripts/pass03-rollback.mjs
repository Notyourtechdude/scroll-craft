// Does ?pass03=0 give back the Pass 02 build, and ?pass02=0 still the one before it? OLD=<url of a build of the previous commit>, NEW=<this build>
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const OLD = process.env.OLD || 'http://localhost:4182/', NEW = process.env.NEW || 'http://localhost:4180/', stops = [0, .09, .2, .3, .37, .47, .6, .66, .78, .9, 1], lit = [.37, .66, .78];
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const shots = async (url) => {
  const pg = await b.newPage({ viewport: { width: 960, height: 540 } }); await pg.goto(url); await pg.waitForFunction(() => window.__al?.state.started, { timeout: 60000 });
  const r = await pg.evaluate(async (stops) => { // same scroll, same camera, clock stopped, random dust hidden
    const { state, scene, camera, renderer, world } = window.__al, out = [], gl = renderer.getContext(), raf = window.requestAnimationFrame.bind(window); state.unlocked = true;
    const max = document.documentElement.scrollHeight - innerHeight;
    for (const p of stops) {
      state.view = { pos: [22 - 30 * p, 9 + 10 * Math.sin(p * 9), 26], tgt: [0, 8, 0] }; scrollTo(0, p * max); await new Promise((r) => setTimeout(r, 80)); state.p = state.target = p; await new Promise((r) => raf(() => raf(r)));
      state.p = state.target = p; await new Promise((r) => raf(r));
      scene.traverse((o) => { const u = o.material?.uniforms; if (u?.uTime) u.uTime.value = 12; if (u?.uP) u.uP.value = p; }); world.extras[2].visible = false;
      renderer.render(scene, camera); const px = new Uint8Array(960 * 540 * 4); gl.readPixels(0, 0, 960, 540, gl.RGBA, gl.UNSIGNED_BYTE, px); let s = ''; for (let i = 0; i < px.length; i += 32768) s += String.fromCharCode(...px.subarray(i, i + 32768)); out.push(btoa(s));
    } return out;
  }, stops); await pg.close(); return r.map((s) => Buffer.from(s, 'base64'));
};
const [old, off, on] = await Promise.all([shots(OLD + '?p=0'), shots(NEW + '?p=0&pass03=0'), shots(NEW + '?p=0')]), [old2, off2] = await Promise.all([shots(OLD + '?p=0&pass02=0'), shots(NEW + '?p=0&pass02=0')]); await b.close();
const diff = (x, y) => { let n = 0; for (let i = 0; i < x.length; i += 4) if (x[i] !== y[i] || x[i + 1] !== y[i + 1] || x[i + 2] !== y[i + 2]) n++; return n; };
const rep = stops.map((p, i) => ({ p, offVsPrevious: diff(old[i], off[i]), pass02OffVsPrevious: diff(old2[i], off2[i]), onVsPrevious: diff(old[i], on[i]) })); console.table(rep);
const pass = rep.every((r) => r.offVsPrevious === 0 && r.pass02OffVsPrevious === 0) && rep.every((r) => !lit.includes(r.p) || r.onVsPrevious > 1000);
mkdirSync(new URL('../review/pass03/', import.meta.url), { recursive: true }); writeFileSync(new URL('../review/pass03/rollback.json', import.meta.url), JSON.stringify(rep, null, 1)); console.log(pass ? 'ok    pass03=0 and pass02=0 match the previous commit pixel for pixel; the light changes the picture where it should' : 'FAIL'); process.exit(pass ? 0 : 1);
