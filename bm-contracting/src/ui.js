import { CHAPTERS, COLUMNS, CRACKS, EMIRATES, SITE } from './content.js';
import { smoothstep } from './env.js';
import lockup from './assets/logo-lockup.png';
import mark from './assets/logo-mark.png';

const $ = (s) => document.querySelector(s);
const pad = (n, l) => String(Math.round(n)).padStart(l, '0');
const ext = 'target="_blank" rel="noopener" data-hover';

// Letters animate one by one, so the readable line is given to assistive tech separately.
function splitWords(line) {
  let n = 0;
  return line.split(' ').map((w) => `<span class="w">${[...w].map((c) => `<span class="ch" style="--i:${n++}">${c}</span>`).join('')}</span>`).join(' ');
}
const contactCard = () => `
  <div class="card-grid">
    <img src="${lockup}" width="332" height="164" alt="Al Sanad Althahabi Building Maintenance">
    <a class="call" href="${SITE.tel}" data-hover><span>Call</span><b>${SITE.phone}</b></a>
    <dl>
      <div><dt>Office</dt><dd>${SITE.office.join('<br>')}</dd></div>
      <div><dt>Hours</dt><dd>${SITE.hours.join('<br>')}</dd></div>
      <div><dt>Follow</dt><dd><a href="${SITE.instagram}" ${ext}>Instagram</a><br><a href="${SITE.linkedin}" ${ext}>LinkedIn</a></dd></div>
    </dl>
    <p class="legal">${SITE.legal.join('<br>')}</p>
  </div>`;

export function createUI({ onJump, onSoundToggle }) {
  document.querySelectorAll('[data-logo]').forEach((i) => { i.src = i.dataset.logo === 'mark' ? mark : lockup; });
  document.querySelectorAll('[data-tel]').forEach((a) => { a.href = SITE.tel; });
  $('link[rel=icon]').href = mark;

  const host = $('#chapters');
  const panels = CHAPTERS.map((c) => {
    const el = document.createElement('section');
    el.className = `panel side-${c.side}${c.hold ? ' hold' : ''}${c.contact ? ' card' : ''}`;
    el.dataset.id = c.id;
    el.innerHTML = `
      <p class="kicker">${c.kicker}</p>
      <h2 aria-label="${c.title.join(' ')}">${c.title.map((l) => `<span class="line" aria-hidden="true">${splitWords(l)}</span>`).join('')}</h2>
      ${c.body ? `<p class="body">${c.body}</p>` : ''}
      ${c.list ? `<ul class="list">${c.list.map((t, i) => `<li style="--i:${i}">${t}</li>`).join('')}</ul>` : ''}
      ${c.id === 'coverage' ? `<ul class="places">${EMIRATES.map((e) => `<li${e.office ? ' class="office"' : ''}>${e.name}</li>`).join('')}</ul>` : ''}
      ${c.contact ? contactCard() : ''}`;
    host.appendChild(el);
    return { el, c };
  });

  const rail = $('#rail');
  rail.innerHTML = CHAPTERS.map((c, i) => `<button type="button" data-i="${i}" data-hover aria-label="${c.label}"><span>${c.label}</span><i></i></button>`).join('');
  const ticks = [...rail.querySelectorAll('button')];
  const jump = (c) => onJump(c.start + (c.end - c.start) * (c.hold ? .9 : c.start === 0 ? 0 : .5));
  ticks.forEach((b) => b.addEventListener('click', () => jump(CHAPTERS[+b.dataset.i])));

  $('#sound').addEventListener('click', (e) => {
    const b = e.currentTarget, on = onSoundToggle();
    b.setAttribute('aria-pressed', on); b.querySelector('i').textContent = on ? 'on' : 'off';
  });

  const pinHost = $('#pins');
  const pinEls = EMIRATES.map((e) => {
    const d = document.createElement('div'); d.className = `pin${e.office ? ' office' : ''}`;
    d.innerHTML = `<b>${e.name}</b>${e.office ? '<span>Our office</span>' : ''}`; pinHost.appendChild(d); return d;
  });

  const els = { prog: $('#rProg'), cols: $('#rCols'), cracks: $('#rCracks'), bar: $('#bar'), hint: $('#hint') };
  $('#rColsN').textContent = `/${COLUMNS}`; $('#rCracksN').textContent = `/${CRACKS}`;
  let current = -1;

  return {
    pins(list, camera, v) {
      list.forEach((q, i) => {
        const el = pinEls[i]; v.copy(q.label).project(camera);
        const k = v.z < 1 ? smoothstep(.45, 1, q.k) : 0;
        el.style.opacity = k; el.style.visibility = k > .01 ? 'visible' : 'hidden';
        el.style.transform = `translate(-50%,-50%) translate(${((v.x * .5 + .5) * innerWidth).toFixed(1)}px,${((-v.y * .5 + .5) * innerHeight).toFixed(1)}px)`;
      });
    },
    update(p, counts, night, onChapter, introK = 1) {
      let cur = 0;
      panels.forEach(({ el, c }, i) => {
        const t = (p - c.start) / (c.end - c.start);
        const v = Math.min(c.id === 'arrival' ? introK : smoothstep(.04, .26, t), c.hold ? 1 : 1 - smoothstep(.82, .98, t));
        el.style.setProperty('--t', v.toFixed(3));
        el.style.visibility = v > .001 ? 'visible' : 'hidden';
        el.style.pointerEvents = v > .6 ? 'auto' : 'none';
        if (p >= c.start) cur = i;
      });
      if (cur !== current) {
        current = cur;
        ticks.forEach((b, i) => { b.classList.toggle('on', i === cur); if (i === cur) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
        onChapter?.(cur);
      }
      els.prog.textContent = pad(p * 100, 1);
      els.cols.textContent = counts.columns; els.cracks.textContent = counts.cracks;
      els.bar.style.transform = `scaleX(${p})`;
      els.hint.style.opacity = (1 - smoothstep(0, .03, p)) * smoothstep(.9, 1, introK);
      // type flips from white to navy in the gap between two chapters
      const day = smoothstep(.092, .112, p) * (1 - smoothstep(.832, .848, p));
      document.documentElement.style.setProperty('--day', day.toFixed(3));
    },
  };
}

export function createCursor() {
  const c = $('#cursor');
  if (!c || matchMedia('(hover: none)').matches) { c?.remove(); return; }
  document.documentElement.classList.add('has-cursor');
  const dot = c.querySelector('i'), ring = c.querySelector('b'), pos = { x: innerWidth / 2, y: innerHeight / 2 }, rp = { ...pos };
  let hover = false;
  addEventListener('pointermove', (e) => { pos.x = e.clientX; pos.y = e.clientY; c.classList.add('live'); hover = !!e.target.closest?.('[data-hover]'); });
  (function tick() {
    rp.x += (pos.x - rp.x) * .16; rp.y += (pos.y - rp.y) * .16;
    dot.style.transform = `translate(${pos.x}px,${pos.y}px)`;
    ring.style.transform = `translate(${rp.x}px,${rp.y}px) scale(${hover ? 1.9 : 1})`;
    requestAnimationFrame(tick);
  })();
}
