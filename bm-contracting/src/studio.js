// Review tool for Pass 02. Dev server only (npm run dev, then /studio.html); never part of the build.
// ?view=hero | swatches | rough   &light=<strip azimuth in degrees>   &pass02=0 old shading   &flat=1 control
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { U } from './env.js';
import { QUERY as q, PASS } from './config.js';
import { SURF, ZINC, RUBBER } from './materials.js';
import { Batch, instMat, plain, cradle, box, tube, WHITE, NAVY, RED } from './batch.js';
import * as S from './shaders.js';

const view = q.get('view') || 'hero', flat = q.has('flat');
const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector('#gl'), antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(devicePixelRatio); renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.NoToneMapping;   // fixed exposure 1, no tone curve, no bloom, no grade: linear to sRGB once
const scene = new THREE.Scene(), items = [];
scene.background = new THREE.Color(.10, .10, .10);
let camera;
const tube40 = new THREE.CylinderGeometry(.5, .5, 1, 96, 1);
{ const a = tube40.attributes; for (let i = 0; i < a.uv.count; i++) if (Math.abs(a.normal.getY(i)) < .5) a.uv.setX(i, a.uv.getX(i) * Math.PI); }

// neutral, fixed light: grey ambient, one strip light that turns, no sun, no fog
U.uAmb.value.setRGB(.6, .6, .6); U.uSunCol.value.setRGB(0, 0, 0); U.uFogDen.value = 0; U.uAir.value.x = 0; U.uP.value = 1; U.uDay.value = 1; U.uNight.value = 0;
U.uPaintY.value = U.uPaintV.value = -50; U.uFill.value = 1; U.uTop.value.setRGB(.3, .3, .3); U.uHor.value.setRGB(.3, .3, .3);
U.uSunDir.value.set(.3, .8, .5).normalize();

const put = (o) => { scene.add(o); return o; };
if (view === 'hero') {
  // one bay of facade with the cradle that paints it
  const W = new Batch(), G = new Batch(), w = (p, s, col = WHITE) => W.add(p, s, { col });
  w([0, .35, -.75], [3.4, 1.5, .2]); w([-1.45, 1.75, -.75], [.5, 1.3, .2], NAVY); w([1.45, 1.75, -.75], [.5, 1.3, .2], RED); w([0, 2.6, -.75], [3.4, .4, .2]);
  G.add([0, 1.75, -.80], [2.4, 1.3, .12], { rnd: .5 });
  put(W.mesh(box, instMat(S.WALL_FS))); put(G.mesh(box, instMat(S.GLASS_FS)));
  const c = put(cradle(2.7, 'x')); c.uOffset.set(0, .25, .05);
  camera = new THREE.PerspectiveCamera(30, 1, .1, 50); camera.position.set(-2.1, 2.15, 5.4); camera.lookAt(0, 1.15, -.1);
} else if (view === 'tangent') {
  // boxes turned every way; the shader tilts each face by a known slope along +u or +v and writes the normal out
  const b = new Batch(); [[0, 0, 0], [.5, .8, .3], [-.7, 2.4, 1.1], [1.3, -1.9, .4]].forEach((rot, i) => b.add([(i - 1.5) * 1.6, 0, 0], [.7, 1, .5], { rot }));
  const m = instMat(`varying vec3 vN, vW, vCol; varying vec2 vUv, vDim; varying vec4 vSurf; varying float vEdge, vRnd, vFresh, vT; uniform vec2 uSlope;
    ${S.NOISE}${S.LIGHT}${S.SURFACE} void main(){ gl_FragColor = vec4(bump(normalize(vN), vW, vUv * vDim, uSlope), 1.); }`, { uSlope: { value: new THREE.Vector2() } });
  put(b.mesh(box, m)); scene.userData.slope = m.uniforms.uSlope.value; scene.background = null;
  const h = 3.4 * innerHeight / innerWidth; camera = new THREE.OrthographicCamera(-3.4, 3.4, h, -h, .1, 50); camera.position.set(3, 5, 9); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
} else {
  const list = view === 'rough' ? [.1, .2, .3, .4, .5, .6, .7, .8].map((r) => [r.toFixed(1), 0, [.9, .9, .9], [r, 1, -1, 0]])
    : [['Masonry paint', 'wall', WHITE], ['Powder coat', 0, RED, SURF.powder], ['Handled coat', 0, RED, SURF.handled], ['Galvanised', 0, ZINC, SURF.zinc], ['Rubber', 0, RUBBER, SURF.rubber],
      ['Bitumen', 3, [.13, .15, .18], SURF.bitumen], ['Carbon wrap', 2, [.045, .048, .055], SURF.carbon], ['Glazed tile', 0, [.62, .63, .65], SURF.tile], ['Glass', 'glass', [0, 0, 0]]];
  const n = list.length, gap = .62;
  list.forEach(([name, kind, col, surf], i) => {
    const x = (i - (n - 1) / 2) * gap, b = new Batch().add([x, 0, 0], [.5, 1, .5], { col: flat ? [.3, .3, .3] : col, surf: flat ? [.5, 0, -1, 0] : surf, rnd: .5 });
    put(b.mesh(tube40, flat ? plain(0) : kind === 'wall' ? instMat(S.WALL_FS) : kind === 'glass' ? instMat(S.GLASS_FS) : plain(kind, .3)));
    items.push({ name, x });
  });
  const h = n * gap * innerHeight / innerWidth / 2;
  camera = new THREE.OrthographicCamera(-n * gap / 2, n * gap / 2, h, -h, .1, 50); camera.position.set(0, 0, 20); camera.updateMatrixWorld();
}
scene.traverse((o) => { if (o.material?.defines) { o.material.defines.STUDIO = 1; if (view !== 'hero') o.material.defines.SWATCH = 1; } });
if (view === 'rough') U.uMicroK.value = 0;
camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();

const rt = new THREE.WebGLRenderTarget(innerWidth * devicePixelRatio, innerHeight * devicePixelRatio, { type: THREE.HalfFloatType, samples: 4 });
const comp = new EffectComposer(renderer, rt); comp.addPass(new RenderPass(scene, camera)); comp.addPass(new OutputPass());
const draw = (deg, rad = 3) => { U.uStrip.value.set(deg * Math.PI / 180, .1, rad, 0); comp.render(0); };
const v = new THREE.Vector3();
if (q.get('labels') !== '0') for (const { name, x } of items) { v.set(x, -.56, .25).project(camera); const s = document.createElement('span'); s.textContent = name; s.style.left = (v.x * .5 + .5) * 100 + '%'; s.style.top = (.5 - v.y * .5) * 100 + '%'; document.querySelector('#lab').append(s); }
draw(+(q.get('light') || 0));
const readAll = () => {
  const w = rt.width, h = rt.height, buf = new Float32Array(w * h * 4), t = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType });
  renderer.setRenderTarget(t); renderer.render(scene, camera); renderer.readRenderTargetPixels(t, 0, 0, w, h, buf); renderer.setRenderTarget(null); t.dispose();
  return { w, h, buf };
};
window.__studio = {
  draw, items, renderer, pass: PASS.material,
  // Linear radiance read from a float target, before any display conversion.
  // Per swatch: a grid of rows across the full tube, [row][column][rgb].
  grid(rows, cols) {
    const { w, h, buf } = readAll(), half = camera.right, out = [];
    for (const { x } of items) out.push(rows.map((y) => Array.from({ length: cols }, (_, c) => {
      const px = Math.min(Math.floor(((x + ((c + .5) / cols * 2 - 1) * .25) / half * .5 + .5) * w), w - 1), py = Math.floor((y / camera.top * .5 + .5) * h), k = (py * w + px) * 4;
      return [buf[k], buf[k + 1], buf[k + 2]];
    })));
    return out;
  },
  // largest angle between the shader's bent normal and the one built from the mesh's own uv directions
  tangent(sign = 1) {
    const mesh = scene.children.find((o) => o.isInstancedMesh), P = box.attributes.position, T = box.attributes.uv, I = box.index, M = new THREE.Matrix4(), out = [];
    for (const [su, sv] of [[.5, 0], [0, .5], [-.3, .4]]) {
      scene.userData.slope.set(su, sv); const { w, h, buf } = readAll();
      for (let i = 0; i < mesh.count; i++) for (let f = 0; f < 6; f++) {
        mesh.getMatrixAt(i, M); const id = [0, 1, 2].map((k) => I.getX(f * 6 + k)), p = id.map((k) => new THREE.Vector3().fromBufferAttribute(P, k).applyMatrix4(M)), t = id.map((k) => new THREE.Vector2().fromBufferAttribute(T, k));
        const e1 = p[1].clone().sub(p[0]), e2 = p[2].clone().sub(p[0]), a = t[1].clone().sub(t[0]), b = t[2].clone().sub(t[0]), d = a.x * b.y - a.y * b.x;
        const Tu = e1.clone().multiplyScalar(b.y).addScaledVector(e2, -a.y).divideScalar(d).normalize(), Tv = e2.clone().multiplyScalar(a.x).addScaledVector(e1, -b.x).divideScalar(d).normalize(), n = e1.clone().cross(e2).normalize();
        if (n.dot(camera.position.clone().normalize()) < .15) continue;
        const c = p[1].clone().add(p[2]).multiplyScalar(.5).project(camera), k = (Math.floor((c.y * .5 + .5) * h) * w + Math.floor((c.x * .5 + .5) * w)) * 4;
        const want = n.clone().addScaledVector(Tu, su * sign).addScaledVector(Tv, sv).normalize(), got = new THREE.Vector3(buf[k], buf[k + 1], buf[k + 2]);
        out.push(got.angleTo(want) * 180 / Math.PI);
      }
    }
    return { faces: out.length, worst: Math.max(...out) };
  },
};
