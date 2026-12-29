// Evidence frames for Pass 02 from the studio (npx vite --port 4181 first)
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(execSync('npm root -g').toString().trim() + '/playwright'); }
const OUT = new URL('../review/pass02/frames/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
await Promise.all([['hero', ''], ['hero', '&pass02=0'], ['swatches', '']].map(async ([v, q]) => {
  const pg = await b.newPage({ viewport: v === 'hero' ? { width: 900, height: 560 } : { width: 1400, height: 330 }, deviceScaleFactor: 2 });
  for (const l of [-55, 0, 55]) { await pg.goto(`http://localhost:4181/studio.html?view=${v}&light=${l}${q}`); await pg.waitForFunction(() => window.__studio); await pg.waitForTimeout(300); await pg.screenshot({ path: `${OUT}${v}${q ? '_before' : ''}_${l}.png` }); }
}));
await b.close();
