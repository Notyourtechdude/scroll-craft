import * as THREE from 'three';
import { U } from './env.js';
import { PASS } from './config.js';
import * as S from './shaders.js';
import { SURF, ZINC, RUBBER } from './materials.js';

const lin = (hex) => new THREE.Color(hex).toArray(); // sRGB hex to linear albedo
export const WHITE = [.80, .81, .82], NAVY = lin('#123f8c'), RED = lin('#c4161e'), STEEL = PASS.material ? ZINC : [.34, .37, .41];

export const instMat = (fs, extra = {}, opts = {}) => new THREE.ShaderMaterial({
  uniforms: { ...U, uDeath: { value: new THREE.Vector2(...(opts.death || [9, 10])) }, uOffset: { value: new THREE.Vector3() }, ...extra },
  defines: { ...(PASS.material && { USE_PBR: 1 }), ...(PASS.light && { USE_CARD: 1 }) },
  vertexShader: S.BUILD_VS, fragmentShader: fs, side: opts.side ?? THREE.FrontSide,
});
export const plain = (kind = 0, gloss = .15, opts) => instMat(S.PLAIN_FS, { uKind: { value: kind }, uGloss: { value: gloss } }, opts);

// Collects instances and turns them into one InstancedMesh with per-instance timing.
export class Batch {
  constructor() { this.items = []; }
  add(pos, scale, { birth = -1, dur = .02, mode = 0, col = WHITE, rot = 0, rnd = .5, fresh = 0, surf = SURF.paint } = {}) {
    this.items.push({ pos, scale, birth, dur, mode, col, rot, rnd, fresh, surf }); return this;
  }
  mesh(geo, mat) {
    const n = this.items.length, g = geo.clone(), m = new THREE.InstancedMesh(g, mat, n), o = new THREE.Object3D();
    o.rotation.order = 'YXZ';
    const A = { aBirth: 1, aDur: 1, aMode: 1, aRnd: 1, aFresh: 1, aCol: 3, aSurf: 4 };
    for (const k in A) A[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * A[k]), A[k]);
    this.items.forEach((it, i) => {
      o.position.set(...it.pos); o.rotation.set(...(Array.isArray(it.rot) ? it.rot : [0, it.rot, 0])); o.scale.set(...it.scale);
      o.updateMatrix(); m.setMatrixAt(i, o.matrix);
      A.aBirth.setX(i, it.birth); A.aDur.setX(i, it.dur); A.aMode.setX(i, it.mode); A.aRnd.setX(i, it.rnd); A.aFresh.setX(i, it.fresh);
      A.aCol.setXYZ(i, ...it.col); A.aSurf.setXYZW(i, ...it.surf);
    });
    for (const k in A) g.setAttribute(k, A[k]);
    m.frustumCulled = false;
    return m;
  }
}

export const box = new THREE.BoxGeometry(1, 1, 1);
// Cylinder whose u runs to pi on the side, so uv * diameter is real metres round the curve as well as along it.
const tubeGeo = new THREE.CylinderGeometry(.5, .5, 1, 20);
{ const { uv, normal } = tubeGeo.attributes; for (let i = 0; i < uv.count; i++) if (Math.abs(normal.getY(i)) < .5) uv.setX(i, uv.getX(i) * Math.PI); }

/** Suspended cradle. Before Pass 02: boxes in two colours. After: built from what a real one is made of. */
export function cradle(len, axis) {
  const at = (u, y, v) => (axis === 'x' ? [u, y, v] : [v, y, u]), sz = at, g = new THREE.Group();
  const b = new Batch(), t = new Batch(), uOffset = { value: new THREE.Vector3() };
  const finish = (batch, geo) => { const m = plain(0, .3); m.uniforms.uOffset = uOffset; g.add(batch.mesh(geo, m)); };
  if (!PASS.material) {
    b.add(at(0, 0, 0), sz(len, .1, .8), { col: STEEL });
    for (const v of [-.4, .4]) for (const y of [.5, 1]) b.add(at(0, y, v), sz(len, .05, .05), { col: RED });
    for (let k = 0; k <= 6; k++) for (const v of [-.4, .4]) b.add(at(-len / 2 + k * len / 6, .5, v), sz(.05, 1, .05), { col: STEEL });
    for (const k of [-.3, .05, .34]) b.add(at(k * len, .22, .1), sz(.3, .34, .3), { col: k > .3 ? NAVY : WHITE });
    finish(b, box);
  } else {
    const along = axis === 'x' ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0];
    const run = (u, y, v, l, d, o) => t.add(at(u, y, v), [d, l, d], { rot: along, ...o });
    b.add(at(0, 0, 0), sz(len, .06, .8), { col: ZINC, surf: SURF.zinc });                                   // deck
    b.add(at(0, .13, .41), sz(len, .2, .02), { col: WHITE, surf: SURF.powder });                             // painted toe board, outer side
    for (const v of [-.4, .4]) { run(0, 1, v, len, .05, { col: RED, surf: SURF.handled }); run(0, .55, v, len, .04, { col: RED, surf: SURF.powder }); } // hand rail, mid rail
    for (let k = 0; k <= 6; k++) for (const v of [-.4, .4]) t.add(at(-len / 2 + k * len / 6, .5, v), [.05, 1, .05], { col: ZINC, surf: SURF.zinc }); // posts
    for (const s of [-1, 1]) {
      const u = s * (len / 2 - .28);
      b.add(at(u, .34, 0), sz(.34, .5, .3), { col: NAVY, surf: SURF.powder }).add(at(u, .64, 0), sz(.2, .1, .2), { col: ZINC, surf: SURF.zinc }); // hoists
      run(u - s * .35, .72, -.49, .3, .15, { col: RUBBER, surf: SURF.rubber }); run(u - s * .35, .72, -.49, .42, .03, { col: ZINC, surf: SURF.zinc }); // wall rollers
      for (const v of [-.3, .3]) run(u, -.12, v, .05, .16, { col: RUBBER, surf: SURF.rubber });              // castors
    }
    for (const k of [-.2, .05, .2]) t.add(at(k * len, .19, .05), [.29, .32, .29], { col: k > .1 ? NAVY : WHITE, surf: SURF.powder }); // paint pails
    finish(b, box); finish(t, tubeGeo);
  }
  g.uOffset = uOffset.value;
  return g;
}
export const tube = tubeGeo;
