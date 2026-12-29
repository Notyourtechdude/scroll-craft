// One self-contained HTML file: npm run build:single  ->  dist-single/al-sanad-althahabi.html
import { build } from 'vite';
import { readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs';
const out = new URL('../dist-single/', import.meta.url).pathname;
await build({ root: new URL('..', import.meta.url).pathname, logLevel: 'warn', build: { outDir: out, emptyOutDir: true, assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false } });
let html = readFileSync(out + 'index.html', 'utf8');
for (const f of readdirSync(out + 'assets')) {
  const body = readFileSync(out + 'assets/' + f, 'utf8');
  if (f.endsWith('.css')) html = html.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${body}</style>`);
  if (f.endsWith('.js')) { html = html.replace(/<script type="module"[^>]*><\/script>/, ''); html = html.replace('</body>', () => `<script type="module">${body.replace(/<\/script/g, '<\\/script')}</script>\n</body>`); }
}
rmSync(out + 'assets', { recursive: true }); rmSync(out + 'index.html');
writeFileSync(out + 'al-sanad-althahabi.html', html);
if (/(src|href)="\.?\/assets/.test(html)) throw new Error('an asset was not inlined');
console.log(`al-sanad-althahabi.html ${(html.length / 1024).toFixed(0)} KB`);
