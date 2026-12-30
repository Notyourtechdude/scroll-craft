// Does ?pass05=0 give back the Pass 04 build, through the whole chain of effects? OLD=<url of a build of the previous commit>, NEW=<this build>
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const OLD = process.env.OLD || 'http://localhost:4182/', NEW = process.env.NEW || 'http://localhost:4180/', stops = [0, .09, .31, .47, .66, .7, .72, .74, .8, .9, 1], dives = [.4, .8, 1.2, 3];
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const shots = async (url) => { // same scroll, same camera, same clock, same dice: the finished picture, not just the scene
  const pg = await b.newPage({ viewport: { width: 640, height: 360 } }); await pg.addInitScript(() => { let s = 7; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; });
  await pg.goto(url); await pg.waitForFunction(() => window.__al?.state.started, { timeout: 60000 });
  const r = await pg.evaluate(async ([stops, dives]) => {
    window.requestAnimationFrame = (f) => { window.__step = f; return 0; }; while (!window.__step) await new Promise((r) => setTimeout(r, 20));
    const { state, renderer, U } = window.__al, out = [], gl = renderer.getContext(); let now = performance.now() + 1e6, goal = 6; if (U.uTime.value > goal) throw new Error('page ran too long before the test took over'); state.unlocked = true; performance.now = () => now;
    const step = (p) => { state.p = state.target = p; state.vel = 0; __step(now); }, until = (t, p) => { step(p); while (t - U.uTime.value > 1e-9) { now += Math.min(.05, t - U.uTime.value) * 1000; step(p); } }; // walk the page's clock to an exact time: grain and drift depend on it
    for (const [p, T] of [...stops.map((p) => [p, 99]), ...dives.map((T) => [0, T])]) {
      state.view = T < 99 ? { pos: [4, 170 - 45 * T, 10], tgt: [0, 0, 0], fov: 70 } : { pos: [22 - 30 * p, 9 + 10 * Math.sin(p * 9), 26], tgt: [0, 8, 0] }; state.fixedT = T; until(goal += .1, p);
      const px = new Uint8Array(640 * 360 * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 640, 360, gl.RGBA, gl.UNSIGNED_BYTE, px); let s = ''; for (let i = 0; i < px.length; i += 32768) s += String.fromCharCode(...px.subarray(i, i + 32768)); out.push(btoa(s));
    } return out;
  }, [stops, dives]); await pg.close(); return r.map((s) => Buffer.from(s, 'base64'));
};
const [old, off, on, none] = await Promise.all([shots(OLD + '?p=0'), shots(NEW + '?p=0&pass05=0'), shots(NEW + '?p=0&mist=full'), shots(NEW + '?p=0&mist=off')]); await b.close();
const diff = (x, y) => { let n = 0, m = 0; for (let i = 0; i < x.length; i += 4) { const e = Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2])); if (e) n++; m = Math.max(m, e); } return [n, m]; }, lit = (x) => new Set(x.filter((_, i) => i % 4 !== 3)).size > 20;
const rep = [...stops.map((p) => 'scroll ' + p), ...dives.map((t) => 'dive ' + t + ' s')].map((at, i) => ({ at, pass05Off: diff(old[i], off[i])[0], mistOff: diff(old[i], none[i])[0], on: diff(old[i], on[i])[0], hasPicture: lit(old[i]) })); console.table(rep);
const misty = (r) => /scroll 0\.7\d?$|dive (0\.4|0\.8|1\.2)/.test(r.at), pass = rep.every((r) => r.pass05Off === 0 && r.mistOff === 0 && r.hasPicture) && rep.every((r) => misty(r) ? r.on > 1000 : r.on === 0);
mkdirSync(new URL('../review/pass05/', import.meta.url), { recursive: true }); writeFileSync(new URL('../review/pass05/rollback.json', import.meta.url), JSON.stringify(rep, null, 1)); console.log(pass ? 'ok    pass05=0 and mist=off match the previous commit pixel for pixel; with mist on, only the misty moments change' : 'FAIL'); process.exit(pass ? 0 : 1);
