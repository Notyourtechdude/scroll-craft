import * as THREE from 'three';
import { U } from './env.js';
import { PASS } from './config.js';
import { FIELD, buildField, tileArrays, tileIndex } from './heightfield.js';
import { TERRAIN_VS, TERRAIN_OLD_VS, TERRAIN_FS } from './shaders.js';

// 256px tiling surface map: xy = normal tilt, a = value. Carries the detail the mesh must not.
function detailMap() {
  const S = 256, h = new Float32Array(S * S), d = new Uint8Array(S * S * 4);
  const hash = (x, y, s) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695040); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  let amp = .5;
  for (let o = 0, f = 8; o < 5; o++, f *= 2, amp *= .55) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S * f, v = y / S * f, i = u | 0, j = v | 0; let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
    const g = (p, q) => hash(p % f, q % f, o);
    const n = (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
    h[y * S + x] += amp * (o < 2 ? n : 1 - Math.abs(n * 2 - 1));
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const at = (p, q) => h[((q + S) % S) * S + (p + S) % S], k = (y * S + x) * 4;
    d[k] = Math.min(Math.max(128 + (at(x - 1, y) - at(x + 1, y)) * 520, 0), 255);
    d[k + 1] = Math.min(Math.max(128 + (at(x, y - 1) - at(x, y + 1)) * 520, 0), 255);
    d[k + 2] = 0; d[k + 3] = Math.min(at(x, y) / 1.05 * 255, 255);
  }
  const t = new THREE.DataTexture(d, S, S); // data, not colour: stays in NoColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export function createTerrain({ mobile }) {
  const group = new THREE.Group();
  const detail = detailMap();
  const uniforms = { ...U, uDetail: { value: detail }, uHasDetail: { value: 1 } };
  if (!PASS.terrain) {
    const n = mobile ? 220 : 340, g = new THREE.PlaneGeometry(420, 420, n, n).rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms, vertexShader: TERRAIN_OLD_VS, fragmentShader: TERRAIN_FS }));
    m.frustumCulled = false; group.add(m);
    const bytes = Object.values(g.attributes).reduce((s, a) => s + a.array.byteLength, g.index.array.byteLength);
    return { group, sample: () => 0, stats: { pass: 'before', meshes: 1, vertices: g.attributes.position.count, triangles: g.index.count / 3, bytes } };
  }

  const t0 = performance.now();
  const field = buildField({ cellsPerTile: mobile ? 24 : 36 });
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: TERRAIN_VS, fragmentShader: TERRAIN_FS });
  const toMesh = (f, tx, tz, c, index) => {
    const { pos, aN } = tileArrays(f, tx, tz, c), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aN', new THREE.BufferAttribute(aN, 4, true));
    g.setIndex(index); g.computeBoundingSphere();
    return new THREE.Mesh(g, mat);
  };
  const index = new THREE.BufferAttribute(tileIndex(field.cellsPerTile), 1);
  const tiles = new THREE.Group(); group.add(tiles);
  let bytes = index.array.byteLength, vertices = 0;
  for (let z = 0; z < FIELD.tiles; z++) for (let x = 0; x < FIELD.tiles; x++) {
    const m = toMesh(field, x, z, field.cellsPerTile, index); tiles.add(m);
    vertices += m.geometry.attributes.position.count;
    bytes += m.geometry.attributes.position.array.byteLength + m.geometry.attributes.aN.array.byteLength;
  }
  let mono;
  return {
    group, sample: field.sample,
    stats: { pass: 'pass01', meshes: tiles.children.length, vertices, triangles: tiles.children.length * index.count / 3, bytes, buildMs: performance.now() - t0 },
    /** Review only: the same field as one unbroken mesh, the reference for the seam check. */
    setMonolithic(on) {
      if (on && !mono) { mono = toMesh(field, 0, 0, field.cells, new THREE.BufferAttribute(tileIndex(field.cells), 1)); group.add(mono); }
      if (mono) mono.visible = on; tiles.visible = !on;
    },
  };
}
