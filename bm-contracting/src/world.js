import * as THREE from 'three';
import { U, smoothstep as ss } from './env.js';
import { EMIRATES, COLUMNS, CRACKS } from './content.js';
import { createTerrain } from './terrain.js';
import { valleyDistance } from './heightfield.js';
import * as S from './shaders.js';

const rng = (seed) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const lin = (hex) => new THREE.Color(hex).toArray(); // sRGB hex to linear albedo

const G = 3.2, FH = 2.1, FLOORS = 6, ROOF = G + FH * FLOORS; // ground storey, floor height, roof = 15.8
const CX = [-6, -3, 0, 3, 6], CZ = [-3.6, 0, 3.6];
const WHITE = [.80, .81, .82], NAVY = lin('#123f8c'), RED = lin('#c4161e'), CONC = [.46, .47, .48], STEEL = [.34, .37, .41];

const instMat = (fs, extra = {}, opts = {}) => new THREE.ShaderMaterial({
  uniforms: { ...U, uDeath: { value: new THREE.Vector2(...(opts.death || [9, 10])) }, uOffset: { value: new THREE.Vector3() }, ...extra },
  vertexShader: S.BUILD_VS, fragmentShader: fs, side: opts.side ?? THREE.FrontSide,
});
const plain = (kind = 0, gloss = .15, opts) => instMat(S.PLAIN_FS, { uKind: { value: kind }, uGloss: { value: gloss } }, opts);

// Collects instances and turns them into one InstancedMesh with per-instance timing.
class Batch {
  constructor() { this.items = []; }
  add(pos, scale, { birth = -1, dur = .02, mode = 0, col = WHITE, rot = 0, rnd = .5, fresh = 0 } = {}) {
    this.items.push({ pos, scale, birth, dur, mode, col, rot, rnd, fresh }); return this;
  }
  mesh(geo, mat) {
    const n = this.items.length, g = geo.clone(), m = new THREE.InstancedMesh(g, mat, n), o = new THREE.Object3D();
    o.rotation.order = 'YXZ';
    const A = { aBirth: 1, aDur: 1, aMode: 1, aRnd: 1, aFresh: 1, aCol: 3 };
    for (const k in A) A[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * A[k]), A[k]);
    this.items.forEach((it, i) => {
      o.position.set(...it.pos); o.rotation.set(...(Array.isArray(it.rot) ? it.rot : [0, it.rot, 0])); o.scale.set(...it.scale);
      o.updateMatrix(); m.setMatrixAt(i, o.matrix);
      A.aBirth.setX(i, it.birth); A.aDur.setX(i, it.dur); A.aMode.setX(i, it.mode); A.aRnd.setX(i, it.rnd); A.aFresh.setX(i, it.fresh);
      A.aCol.setXYZ(i, ...it.col);
    });
    for (const k in A) g.setAttribute(k, A[k]);
    m.frustumCulled = false;
    return m;
  }
}

/* Large cracks are real ribbons so resin can travel along them. */
const CRACK_LINES = [ // face, from (u, y), to (u, y). g = gable, f = stair-core front
  ['g', -3.2, 15.0, -.5, 9.6], ['g', 3.0, 15.2, 1.3, 10.4], ['f', 4.8, 14.7, 6.5, 10.5], ['g', -.3, 12.9, 3.3, 8.3],
  ['g', -3.9, 11.6, -2.3, 8.8], ['f', 5.0, 11.4, 5.9, 8.0], ['g', 3.8, 12.2, 2.7, 6.2], ['f', 6.5, 9.2, 4.8, 6.0],
  ['g', -3.6, 8.4, -1.3, 4.2], ['g', .5, 7.8, 3.7, 4.0], ['f', 5.1, 6.4, 6.3, 3.7], ['g', -1.7, 7.2, .5, 3.6],
];
function buildCracks(rand) {
  const pos = [], aC = [], idx = [], ports = [];
  const place = (face, u, y, lift) => (face === 'g' ? [7 + lift, y, u] : [u, y, 4.5 + lift]);
  const ribbon = (face, pts, l0, l1, order, half) => {
    const base = pos.length / 3;
    pts.forEach(([u, y], i) => {
      const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)];
      const du = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(du, dy) || 1, k = i / (pts.length - 1);
      for (const s of [-1, 1]) {
        pos.push(...place(face, u - dy / l * half * s, y + du / l * half * s, .035)); aC.push(l0 + (l1 - l0) * k, s, order, half);
      }
      if (i) { const q = base + i * 2; idx.push(q - 2, q - 1, q, q, q - 1, q + 1); }
    });
  };
  const jag = (u0, y0, u1, y1, n, amp) => {
    let p = [[u0, y0], [u1, y1]];
    while (p.length < n) {
      const o = [p[0]]; for (let i = 1; i < p.length; i++) {
        const a = p[i - 1], b = p[i], dx = b[0] - a[0], dy = b[1] - a[1], j = (rand() - .5) * amp;
        o.push([(a[0] + b[0]) / 2 - dy * j, (a[1] + b[1]) / 2 + dx * j], b);
      } p = o;
    } return p;
  };
  CRACK_LINES.forEach(([f, a, b, c, d], i) => {
    const order = i / CRACK_LINES.length, main = jag(a, b, c, d, 33, .75);
    ribbon(f, main, 0, 1, order, .075);
    for (const at of [9, 20]) {
      const s = main[at], sg = rand() > .5 ? 1 : -1, L = .6 + rand() * .8, lo = f === 'g' ? -4.2 : 4.4, hi = f === 'g' ? 4.2 : 6.8;
      const e = [Math.min(Math.max(s[0] + sg * L, lo), hi), Math.max(s[1] - L * (.4 + rand() * .7), 3.4)];
      ribbon(f, jag(s[0], s[1], e[0], e[1], 13, .8), at / 32, Math.min(at / 32 + .45, 1), order, .05);
    }
    for (const at of [3, 11, 19, 27]) ports.push({ p: place(f, main[at][0] + .13, main[at][1], .07), i, at, f });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(aC, 4)); g.setIndex(idx);
  return { g, ports };
}

export function createWorld(scene, { mobile }) {
  const rand = rng(7), group = new THREE.Group(); scene.add(group);
  const box = new THREE.BoxGeometry(1, 1, 1);

  const sky = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: S.SKY_VS, fragmentShader: S.SKY_FS, side: THREE.BackSide, depthWrite: false, depthTest: false }));
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);

  const terrain = createTerrain({ mobile }); group.add(terrain.group);

  /* ---- the building as found ---- */
  const W = new Batch(), GL = new Batch();
  const w = (x, y, z, sx, sy, sz, col = WHITE, o = {}) => W.add([x, y, z], [sx, sy, sz], { col, rnd: rand(), ...o });
  const glass = (x, y, z, sx, sy, sz) => GL.add([x, y, z], [sx, sy, sz], { rnd: rand() });
  CX.forEach((x) => CZ.forEach((z) => w(x, G / 2, z, .5, G, .5)));
  CZ.forEach((z) => w(0, G - .17, z, 13.6, .34, .36));
  w(-.05, G + .11, 0, 14.0, .22, 8.96);                                       // first slab
  w(-4.6, 1.6, -1.8, 2.4, 3.2, 3.1); glass(-4.6, 1.2, -.24, 1.1, 2.3, .06);     // lobby
  for (let i = 0; i < FLOORS; i++) {
    const y = G + i * FH;
    if (i) w(-1.425, y + .11, 0, 11.25, .24, 9.12);
    for (let b = 0; b < 4; b++) {
      const x = -5.6 + b * 2.8, balc = b === 1 || b === 3;
      for (const s of [1, -1]) {
        const open = balc && s > 0, sill = open ? .1 : .72;
        if (!open) w(x, y + .22 + sill / 2, 4.38 * s, 2.5, sill, .2);
        glass(x, y + .22 + sill + (1.74 - sill) / 2, 4.32 * s, 2.5, 1.74 - sill, .12);
        w(x, y + 2.02, 4.38 * s, 2.5, .16, .2);
        if (open) {
          w(x, y + .1, 5.0, 2.56, .2, 1.15);
          w(x, y + .6, 5.53, 2.56, .82, .1, i % 2 ? WHITE : WHITE);
          w(x - 1.23, y + .6, 5.0, .1, .82, 1.0); w(x + 1.23, y + .6, 5.0, .1, .82, 1.0);
        }
      }
    }
    for (let b = 0; b < 5; b++) { const x = -7 + b * 2.8 + (b ? 0 : .17); if (b < 4) w(x, y + FH / 2, 4.42, .34, FH, .3); w(x, y + FH / 2, -4.42, .34, FH, .3); }
    // west side: two windows a floor
    w(-6.9, y + FH / 2, 0, .2, FH, 2.6); w(-6.9, y + FH / 2, 3.7, .2, FH, 1.5); w(-6.9, y + FH / 2, -3.7, .2, FH, 1.5);
    for (const z of [-2.12, 2.12]) { w(-6.9, y + .5, z, .2, 1, 1.66); w(-6.9, y + 1.95, z, .2, .3, 1.66); glass(-6.86, y + 1.4, z, .1, .82, 1.66); }
    // split units, one of the honest details of any local facade
    if (rand() > .25) w(-2.8 + (i % 2) * 5.6 * (rand() > .5 ? 1 : 0), y + .62, 4.78, .62, .46, .34, [.62, .63, .64]);
  }
  w(5.6, G + FH * 3, 4.4, 2.8, FH * FLOORS, .2, NAVY);                          // stair core, front
  w(4.24, G + FH * 3 + .35, 4.52, .3, FH * FLOORS + .7, .5, RED);               // fin
  w(6.9, G + FH * 3, 0, .2, FH * FLOORS, 9);                                    // blank gable
  w(5.6, G + FH * 3, -4.4, 2.8, FH * FLOORS, .2);
  w(0, ROOF + .02, 0, 13.9, .16, 8.9, [.5, .5, .5]);
  for (const s of [1, -1]) { w(0, ROOF + .4, 4.4 * s, 14, .8, .2, s > 0 ? WHITE : WHITE); w(6.9 * s, ROOF + .4, 0, .2, .8, 8.6); }
  w(-5, ROOF + 1.1, -2.7, 2.6, 2.2, 2.6);
  w(3.6, ROOF + .75, -2.9, 1.5, 1.3, 1.5, [.7, .71, .72]); w(5.5, ROOF + .75, -2.9, 1.5, 1.3, 1.5, [.7, .71, .72]);
  /* villa */
  const V = [.84, .82, .78];
  w(-18.8, 3.0, -3, 8.2, 6, 7.8, V); w(-18.8, 6.2, -3, 8.6, .4, 8.2, V); w(-18.8, 3.1, 1.0, 8.4, .22, .6, V);
  w(-18.8, 2.9, 2.0, 3.2, .3, 2.2, NAVY); w(-20.2, 1.4, 2.9, .3, 2.8, .3, V); w(-17.4, 1.4, 2.9, .3, 2.8, .3, V);
  w(-18.8, 1.15, .95, 1.3, 2.3, .14, RED);
  for (const x of [-21.5, -16.1]) for (const y of [1.5, 4.5]) glass(x, y, .92, 1.5, 1.5, .12);
  glass(-18.8, 4.5, .92, 1.9, 1.5, .12);
  for (const z of [-5, -2.6, -.6]) for (const y of [1.6, 4.5]) glass(-14.68, y, z, .12, 1.4, 1.1);
  w(-25.6, .6, 1, .2, 1.2, 13); w(-20, .6, 7.4, 11, 1.2, .2);

  /* columns get a cast jacket; the middle ones a carbon wrap */
  const bars = [], bk = [], CF = new Batch(), births = [];
  const bar = (birth, a, b, ha, hb) => { bars.push(...a, ...b); bk.push(birth, ha, birth, hb); };
  let c = 0;
  for (const z of [CZ[2], CZ[1], CZ[0]]) CX.forEach((x, ix) => {
    const k = c++ / COLUMNS;
    if (ix % 2) { // carbon fibre
      const b = .335 + k * .035; births.push(b);
      for (let r = 0; r < 6; r++) CF.add([x, .32 + r * .47, z], [.56, .36, .56], { birth: b + r * .003, dur: .012, mode: 1, col: [.045, .048, .055], fresh: 1 });
      return;
    }
    const b0 = .232 + k * .03, b = .29 + k * .045, r = .37; births.push(b);
    for (const [dx, dz] of [[-r, -r], [0, -r], [r, -r], [r, 0], [r, r], [0, r], [-r, r], [-r, 0]]) for (let s = 0; s < 6; s++)
      bar(b0, [x + dx, .05 + s * .5, z + dz], [x + dx, .55 + s * .5, z + dz], s / 6, (s + 1) / 6);
    for (let h = .15; h < 3; h += .19) { const q = [[-r, -r], [r, -r], [r, r], [-r, r]]; for (let e = 0; e < 4; e++) { const a = q[e], d = q[(e + 1) % 4]; bar(b0 + .006, [x + a[0], h, z + a[1]], [x + d[0], h, z + d[1]], h / 3, h / 3); } }
    w(x, 1.42, z, .92, 2.84, .92, WHITE, { birth: b, dur: .03, fresh: 1 });
  });
  CZ.forEach((z, i) => {
    CF.add([0, G - .36, z], [13.4, .035, .24], { birth: .335 + i * .012, dur: .03, mode: 2, col: [.045, .048, .055] });
    for (let x = -5.6; x <= 5.7; x += .7) if (CX.every((q) => Math.abs(q - x) > .5)) CF.add([x, G - .2, z], [.15, .36, .42], { birth: .355 + i * .008 + (x + 6) * .0015, dur: .01, mode: 1, col: [.045, .048, .055] });
  });
  const wall = W.mesh(box, instMat(S.WALL_FS)), windows = GL.mesh(box, instMat(S.GLASS_FS)), carbon = CF.mesh(box, plain(2));
  group.add(wall, windows, carbon);
  const barGeo = new THREE.BufferGeometry();
  barGeo.setAttribute('position', new THREE.Float32BufferAttribute(bars, 3)); barGeo.setAttribute('aK', new THREE.Float32BufferAttribute(bk, 2));
  const rebar = new THREE.LineSegments(barGeo, new THREE.ShaderMaterial({ uniforms: { uP: U.uP, uGrey: U.uGrey, uCol: { value: new THREE.Color(0x6a3a22) }, uHead: { value: new THREE.Color(0x3f8dff).multiplyScalar(1.5) } }, vertexShader: S.BARS_VS, fragmentShader: S.BARS_FS }));
  rebar.frustumCulled = false; group.add(rebar);

  /* temporary works: red props while the columns are open */
  const PR = new Batch();
  for (const x of [-4.5, -1.5, 1.5, 4.5]) for (const z of [-1.8, 1.8]) {
    const birth = .222 + rand() * .012;
    PR.add([x, 1.0, z], [.13, 2.0, .13], { birth, col: RED }).add([x, 2.4, z], [.08, .95, .08], { birth: birth + .008, col: STEEL });
    PR.add([x, .03, z], [.4, .06, .4], { birth, col: STEEL }).add([x, 2.86, z], [.4, .06, .4], { birth: birth + .012, col: STEEL });
  }
  const props = PR.mesh(box, plain(0, .3, { death: [.392, .41] })); group.add(props);

  /* cracks, injection ports */
  const cracks = buildCracks(rand);
  const crackMesh = new THREE.Mesh(cracks.g, new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: S.CRACK_VS, fragmentShader: S.CRACK_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  crackMesh.frustumCulled = false; crackMesh.renderOrder = 1; group.add(crackMesh);
  const PT = new Batch();
  cracks.ports.forEach(({ p, i, at, f }) => {
    const birth = .402 + i * .003 + at * .0004, sx = f === 'g' ? [.07, .15, .15] : [.15, .15, .07], tip = f === 'g' ? [p[0] + .1, p[1], p[2]] : [p[0], p[1], p[2] + .1];
    PT.add(p, sx, { birth, mode: 1, col: RED }).add(tip, f === 'g' ? [.16, .06, .06] : [.06, .06, .16], { birth, mode: 1, col: [.7, .71, .73] });
  });
  const ports = PT.mesh(box, plain(0, .5, { death: [.545, .562] })); group.add(ports);

  /* roof: insulation boards, then membrane */
  const IN = new Batch(), ME = new Batch(), RO = new Batch(), STRIPS = 9, deck = ROOF + .1;
  for (let i = 0; i < 12; i++) for (let j = 0; j < 7; j++) IN.add([-6.1 + i * 1.11, deck + .05, -3.7 + j * 1.235], [1.06, .1, 1.18], { birth: .548 + (i + j) * .0016 + rand() * .003, dur: .012, mode: 1, col: rand() > .5 ? [.42, .58, .74] : [.46, .62, .78] });
  for (let i = 0; i < STRIPS; i++) {
    const z = -4.0 + i * 1.0;
    ME.add([0, deck + .13 + (i % 2) * .012, z], [13.4, .03, 1.08], { birth: .578 + i * .0035, dur: .03, mode: 2, col: [.13, .15, .18] });
    RO.add([0, deck + .3, z], [.36, 1.06, .36], { rot: [Math.PI / 2, 0, 0], birth: .574 + i * .0035, dur: .003, mode: 1, col: [.10, .12, .15] });
  }
  const boards = IN.mesh(box, plain(0, .1)), membrane = ME.mesh(box, plain(3, .3));
  const rolls = RO.mesh(new THREE.CylinderGeometry(.5, .5, 1, 18), plain(0, .3, { death: [.638, .642] }));
  group.add(boards, membrane, rolls);

  /* paving */
  const TI = new Batch();
  for (let i = 0; i < 16; i++) for (let j = 0; j < 6; j++) {
    const edge = i === 0 || i === 15 || j === 0 || j === 5, dia = (i + j) % 8 === 0;
    TI.add([-7.5 + i, .06 + (rand() - .5) * .03, 6.6 + j], [.95, .07, .95], { birth: .762 + i * .0024 + j * .002, dur: .02, mode: 3, col: edge ? NAVY : dia ? RED : [.62, .63, .65], rnd: rand() });
  }
  const paving = TI.mesh(box, plain(4, .35)); group.add(paving);

  /* suspended cradles that ride the paint front */
  const cradle = (len, axis) => {
    const b = new Batch(), at = (u, y, v) => (axis === 'x' ? [u, y, v] : [v, y, u]), sz = (u, y, v) => (axis === 'x' ? [u, y, v] : [v, y, u]);
    b.add(at(0, 0, 0), sz(len, .1, .8), { col: STEEL });
    for (const v of [-.4, .4]) for (const y of [.5, 1]) b.add(at(0, y, v), sz(len, .05, .05), { col: RED });
    for (let k = 0; k <= 6; k++) for (const v of [-.4, .4]) b.add(at(-len / 2 + k * len / 6, .5, v), sz(.05, 1, .05), { col: STEEL });
    for (const k of [-.3, .05, .34]) b.add(at(k * len, .22, .1), sz(.3, .34, .3), { col: k > .3 ? NAVY : WHITE });
    return b.mesh(box, plain(0, .3));
  };
  const cr1 = cradle(11, 'x'), cr2 = cradle(8, 'z'); group.add(cr1, cr2);
  const ropeGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(24), 3));
  const ropes = new THREE.LineSegments(ropeGeo, new THREE.LineBasicMaterial({ color: 0x20262e })); ropes.frustumCulled = false; group.add(ropes);

  /* town on the valley floor, sitting on whatever terrain is active */
  const C = new Batch();
  for (let i = 0, n = mobile ? 150 : 330, tries = 0; i < n && tries < 9000; tries++) {
    const r = 44 + Math.pow(rand(), .8) * 100, a = rand() * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (valleyDistance(x, z) > 62 || (Math.abs(x) < 34 && z > 26 && z < 78)) continue;
    const h = 2.4 + Math.pow(rand(), 2.6) * 11, y = terrain.sample(x, z), t = .42 + rand() * .3;
    C.add([x, y - 1 + (h + 1) / 2, z], [3 + rand() * 5, h + 1, 3 + rand() * 5], { col: [t, t * (.93 + rand() * .05), t * (.82 + rand() * .1)], rot: Math.round(rand() * 3) * .5 + .12, rnd: rand() }); i++;
  }
  const town = C.mesh(box, plain(1)); group.add(town);

  /* date palms */
  const P = new Batch();
  for (const [x, z, h] of [[-11.2, -7, 5.4], [11.5, -8, 6], [15, -5.5, 5], [-10.5, -11, 6.4], [-26.8, 4, 5.6], [-12.2, 4.6, 5.2], [17.5, -11, 6.2], [-27.5, -6, 6], [20, 2, 5.4], [-29, 11, 5]]) {
    const y = 0, g = [.16, .24, .10];
    for (let k = 0; k < 5; k++) P.add([x, y + h * (k + .5) / 5, z], [.34 - k * .025, h / 5 + .02, .34 - k * .025], { col: k % 2 ? [.25, .19, .13] : [.21, .16, .11], rot: k * .6 });
    for (let k = 0; k < 13; k++) {
      const a = k / 13 * 6.283 + rand() * .3, up = k % 2 ? .42 : .1, L = 1.35, s = Math.sin(a), q = Math.cos(a), t = .8 + rand() * .4, col = g.map((v) => v * t);
      const r1 = L / 2 * Math.cos(up), y1 = y + h + L / 2 * Math.sin(up);
      P.add([x + s * r1, y1, z + q * r1], [.34, .03, L], { col, rot: [-up, a, 0] });
      const dn = -.75 + up * .5, r2 = L * Math.cos(up) + L / 2 * Math.cos(dn), y2 = y + h + L * Math.sin(up) + L / 2 * Math.sin(dn);
      P.add([x + s * r2, y2, z + q * r2], [.24, .03, L], { col, rot: [-dn, a, 0] });
    }
  }
  const palms = P.mesh(box, plain(0, .1)); group.add(palms);

  /* rain */
  const RN = mobile ? 1500 : 3600, rp = new Float32Array(RN * 6), rs = new Float32Array(RN * 4);
  for (let i = 0; i < RN; i++) {
    const a = [rand() * 44, rand() * 28, rand() * 44], s = rand();
    rp.set([...a, ...a], i * 6); rs.set([s, 0, s, 1], i * 4);
  }
  const rg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(rp, 3)).setAttribute('aS', new THREE.BufferAttribute(rs, 2));
  const uCenter = { value: new THREE.Vector3() };
  const rain = new THREE.LineSegments(rg, new THREE.ShaderMaterial({ uniforms: { ...U, uCenter }, vertexShader: S.RAIN_VS, fragmentShader: S.RAIN_FS, transparent: true, depthWrite: false }));
  rain.frustumCulled = false; rain.renderOrder = 4; group.add(rain);

  /* dust in the light; the cursor pushes it aside */
  const N = mobile ? 700 : 1600, pp = new Float32Array(N * 3), ps = new Float32Array(N), pz = new Float32Array(N);
  for (let i = 0; i < N; i++) { pp.set([(rand() - .5) * 100, rand() * 48, (rand() - .5) * 100], i * 3); ps[i] = rand(); pz[i] = .5 + rand() * 1.3; }
  const pg = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pp, 3)).setAttribute('aSeed', new THREE.BufferAttribute(ps, 1)).setAttribute('aSize', new THREE.BufferAttribute(pz, 1));
  const partMat = new THREE.ShaderMaterial({
    uniforms: { ...U, uPix: { value: 1 }, uVel: { value: 0 }, uRO: { value: new THREE.Vector3() }, uRD: { value: new THREE.Vector3(0, 0, -1) }, uCenter, uColA: { value: new THREE.Color(0xdce8ff) } },
    vertexShader: S.PART_VS, fragmentShader: S.PART_FS, transparent: true, depthWrite: false,
  });
  const dust = new THREE.Points(pg, partMat); dust.frustumCulled = false; dust.renderOrder = 5; group.add(dust);

  /* light columns: one for the intro, one per emirate */
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 36, 1, true).translate(0, .5, 0);
  const mkBeam = (col) => {
    const m = new THREE.Mesh(beamGeo, new THREE.ShaderMaterial({ uniforms: { uI: { value: 0 }, uTime: U.uTime, uCol: { value: new THREE.Color(col) } }, vertexShader: S.BEAM_VS, fragmentShader: S.BEAM_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    m.frustumCulled = false; m.visible = false; m.renderOrder = 3; group.add(m); return m;
  };
  const beam = mkBeam(0x9cc4ff); beam.material.uniforms.uCol.value.multiplyScalar(2);
  const pins = EMIRATES.map((e, i) => {
    const m = mkBeam(e.office ? 0xff2a34 : 0x5d9dff), x = -42 + i * 16.8, z = -15 - Math.cos((i - 2.5) / 2.5 * 1.3) * 16;
    m.material.uniforms.uCol.value.multiplyScalar(e.office ? 2.6 : 1.7);
    m.position.set(x, terrain.sample(x, z), z); m.scale.set(e.office ? .75 : .5, e.office ? 34 : 26, e.office ? .75 : .5);
    return { mesh: m, name: e.name, office: e.office, label: new THREE.Vector3(x, m.position.y + (e.office ? 15 : 10), z) };
  });
  const mkRing = (col) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(.955, 1, 160).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2.4), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.position.y = .3; m.visible = false; m.frustumCulled = false; group.add(m); return m;
  };
  const ring1 = mkRing(0xe01822), ring2 = mkRing(0x3f86ff);

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), M = new THREE.Matrix4(), Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  const extras = [town, palms, dust, rain];

  return {
    terrain, pins, birthsOfColumns: births, extras,
    setPixelRatio(r) { partMat.uniforms.uPix.value = r; },
    setIntro(T) {
      const t = T - 3.55, charge = ss(2.0, 3.55, T), on = T > 1.6 && T < 11;
      U.uPulse.value = t > 0 && t < 9 ? Math.exp(-t * .8) : 0;
      beam.visible = on;
      if (on) {
        const rise = t > 0 ? 1 - Math.pow(1 - Math.min(t / .5, 1), 3) : 0, wd = t > 0 ? .5 + Math.exp(-t * 3) * 2.2 : .15 + charge * .35;
        beam.scale.set(wd, t > 0 ? 24 + rise * 170 : 18 + charge * 10, wd); beam.position.y = -1;
        beam.material.uniforms.uI.value = t > 0 ? 2.2 * Math.exp(-t * .6) : charge * 1.4;
      }
      for (const [r, d, k] of [[ring1, 0, 48], [ring2, .28, 40]]) {
        const tt = t - d; r.visible = tt > 0 && tt < 5;
        if (r.visible) { r.scale.setScalar(.5 + tt * k); r.material.opacity = Math.exp(-tt * .75); }
      }
    },
    counts(p) {
      return {
        columns: births.filter((b) => p >= b + .02).length,
        cracks: Array.from({ length: CRACKS }, (_, i) => U.uFill.value * 1.35 - (i / CRACKS) * .85 >= .44).filter(Boolean).length,
      };
    },
    update(p, time, vel, mouse, camera) {
      sky.position.copy(camera.position); uCenter.value.copy(camera.position);
      rebar.visible = p > .225; props.visible = p > .21 && p < .415; ports.visible = p > .398 && p < .565;
      crackMesh.visible = p < .83; rain.visible = U.uRain.value > .002;
      boards.visible = p > .54 && p < .66; membrane.visible = p > .57;
      rolls.visible = p > .57 && p < .645;
      if (rolls.visible) {
        for (let i = 0; i < STRIPS; i++) {
          const t = Math.min(Math.max((p - .578 - i * .0035) / .03, 0), 1), e = 1 - Math.pow(1 - t, 3), r = .5 - .3 * e;
          M.compose(new THREE.Vector3(-6.7 + 13.4 * e, deck + .14 + r / 2, -4 + i), Q, new THREE.Vector3(r, 1.06, r)); rolls.setMatrixAt(i, M);
        }
        rolls.instanceMatrix.needsUpdate = true;
      }
      const ride = p > .715 && p < .83; cr1.visible = cr2.visible = ropes.visible = ride;
      if (ride) {
        const y = Math.min(Math.max(U.uPaintY.value - 1.1, .15), 15.2), a = ropeGeo.attributes.position;
        cr1.material.uniforms.uOffset.value.set(-1.2, y, 6.15); cr2.material.uniforms.uOffset.value.set(7.65, y, 0);
        [[-6.4, 6.15], [4, 6.15]].forEach(([x, z], i) => { a.setXYZ(i * 2, x, y + 1, z); a.setXYZ(i * 2 + 1, x, ROOF + .9, 4.4); });
        [-3.7, 3.7].forEach((z, i) => { a.setXYZ(4 + i * 2, 7.65, y + 1, z); a.setXYZ(5 + i * 2, 6.9, ROOF + .9, z); });
        a.needsUpdate = true;
      }
      pins.forEach((q, i) => {
        const k = ss(.845 + i * .006, .875 + i * .006, p) * (1 - ss(.925, .965, p) * .72);
        q.k = k; q.mesh.visible = k > .002; q.mesh.material.uniforms.uI.value = k * 2.2;
      });
      partMat.uniforms.uVel.value = vel;
      ndc.set(mouse.x, mouse.y); ray.setFromCamera(ndc, camera);
      partMat.uniforms.uRO.value.copy(ray.ray.origin); partMat.uniforms.uRD.value.copy(ray.ray.direction);
    },
  };
}
