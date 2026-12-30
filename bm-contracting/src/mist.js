// PASS 05 / cloud and mist you can pass through.
// The opening dive falls through a cloud deck; after the rain the camera drops through a bank of mist beside the block.
// Each is a box of air with a density in it. A ray per pixel walks through the box, adds up the light scattered
// towards the eye and stops at the first solid thing. Nothing is carried from frame to frame, so nothing can ghost.
// Approximations: light bounced more than once is a brightness term, and shadows between puffs use a few samples.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { U, smoothstep as ss } from './env.js';
import { NOISE, LIGHT } from './shaders.js';
import { AIR } from './air.js';
import { PASS } from './config.js';

export const DIVE_END = 3.55;   // seconds: the landing flash, which hides the deck being switched off
/* glow: brightness of direct light (moonlight needs help to read). ask: how much of the light comes from the open sky.
   at: where in the noise the bank starts, picked so the camera's path meets cloud. */
/* centre and half size in metres. tile: metres covered by one repeat of the big shapes. open: how much sky is left
   between them. sigma: light lost per metre at full density. floor: 1 = sits on the ground, no soft underside. */
export const BANKS = {
  deck: { c: [0, 104, 8], h: [190, 30, 190], tile: 110, open: .33, sigma: .11, wind: [3.2, 0, 1.1], floor: 0, glow: 1.65, ask: .42, at: [100, 10, 60] },
  bank: { c: [-4, 7, 15], h: [34, 12, 32], tile: 62, open: .36, sigma: .075, wind: [.55, .05, .2], floor: 1, glow: 1, ask: 1, at: [0, 0, 0] },
};
/* scale and max: size of the mist picture against the screen, and its most pixels. steps: along the view ray. sun: towards the light. */
export const TIERS = { full: { scale: .5, max: 520e3, steps: 40, sun: 3 }, light: { scale: .34, max: 130e3, steps: 22, sun: 2 } };

/** Which bank is in play, and how thick it is. Scroll decides the mist, the intro clock decides the deck. */
export function bankAt(p, T) {
  if (T >= 0 && T < DIVE_END) return ['deck', 1];
  const k = T < 5.6 ? 0 : ss(.688, .708, p) * (1 - ss(.736, .775, p));
  return k > .002 ? ['bank', k] : null;
}

/* Tiling 3D noise. R: big billowing masses. G: finer billows that eat into the edges. */
export function noiseVolume(S) {
  const hash = (x, y, z, s) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1442695040); n = Math.imul(n ^ (n >>> 13), 1274126177); n = Math.imul(n ^ (n >>> 15), 1911520717); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const value = (F, s) => { const g = new Float32Array(F ** 3); for (let i = 0; i < g.length; i++) g[i] = hash(i % F, (i / F | 0) % F, i / F / F | 0, s); const sm = (t) => t * t * (3 - 2 * t); return (x, y, z) => { const i = x * F | 0, j = y * F | 0, k = z * F | 0, a = sm(x * F - i), b = sm(y * F - j), c = sm(z * F - k), G = (p, q, r) => g[(p % F) + (q % F) * F + (r % F) * F * F], L = (r) => (G(i, j, r) * (1 - a) + G(i + 1, j, r) * a) * (1 - b) + (G(i, j + 1, r) * (1 - a) + G(i + 1, j + 1, r) * a) * b; return L(k) * (1 - c) + L(k + 1) * c; }; };
  const billow = (F, s) => { const g = new Float32Array(F ** 3 * 3); for (let i = 0; i < F ** 3; i++) for (let e = 0; e < 3; e++) g[i * 3 + e] = hash(i % F, (i / F | 0) % F, i / F / F | 0, s + e); return (x, y, z) => { const u = x * F, v = y * F, w = z * F, i = u | 0, j = v | 0, k = w | 0; let m = 9; for (let r = k - 1; r <= k + 1; r++) for (let q = j - 1; q <= j + 1; q++) for (let p = i - 1; p <= i + 1; p++) { const o = (((p + F) % F) + ((q + F) % F) * F + ((r + F) % F) * F * F) * 3, a = p + g[o] - u, b = q + g[o + 1] - v, c = r + g[o + 2] - w, d = a * a + b * b + c * c; if (d < m) m = d; } return 1 - Math.min(Math.sqrt(m), 1); }; };
  const v1 = value(4, 1), v2 = value(8, 2), b1 = billow(4, 10), b2 = billow(8, 20), b3 = billow(13, 30), d = new Uint8Array(S ** 3 * 2);
  for (let z = 0, o = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++, o += 2) {
    const a = x / S, b = y / S, c = z / S, w = b2(a, b, c);
    d[o] = 255 * Math.min(Math.max((.34 * v1(a, b, c) + .16 * v2(a, b, c) + .34 * b1(a, b, c) + .16 * w - .2) / .62, 0), 1); d[o + 1] = 255 * (.55 * w + .45 * b3(a, b, c));
  }
  const t = new THREE.Data3DTexture(d, S, S, S); // data, not colour
  t.format = THREE.RGFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const DEPTH = /* glsl */ `
uniform sampler2D tDepth; uniform mat4 uInvPV; uniform vec3 uEye; varying vec2 vUv;
vec3 worldAt(vec2 uv, float z){ vec4 q = uInvPV * vec4(vec3(uv, z) * 2. - 1., 1.); return q.xyz / q.w; }
float solidAt(vec2 uv){ float z = texture2D(tDepth, uv).r; return z > .999999 ? 1e4 : length(worldAt(uv, z) - uEye); }
`;
const MARCH_FS = /* glsl */ `
precision highp sampler3D;
${NOISE}
#define cameraPosition uEye
${DEPTH}
${LIGHT}
${PASS.air ? '' : AIR}
uniform sampler3D tNoise; uniform vec3 uC, uH, uWind, uTop, uHor; uniform vec4 uShape; uniform vec2 uLit; uniform int uSteps, uSun;   // tile, open, sigma, floor
float mass(vec3 p){                       // > 0 inside a puff; how far below zero says how empty it is here
  vec3 q = abs(p - uC) / uH;
  float r = length(q.xz), low = (p.y - uC.y) / uH.y;
  float edge = (1. - smoothstep(.55, 1., r)) * (1. - smoothstep(.25, 1., low)) * mix(smoothstep(-1., -.45, low), 1., uShape.w);
  return texture(tNoise, (p - uWind) / uShape.x).r * edge - uShape.y;
}
float density(vec3 p, float m){           // finer billows eat the thin rim and leave the core alone
  float e = texture(tNoise, (p - uWind * 1.35) / (uShape.x * .23)).g;
  return clamp((m - (1. - e) * .26 * (1. - smoothstep(0., .3, m))) * 4., 0., 1.);
}
float hg(float c, float g){ float k = 1. + g * g - 2. * g * c; return (1. - g * g) / (k * sqrt(k)) * .25; }   // times pi: same units as shade()
void main(){
  gl_FragColor = vec4(0., 0., 0., 1.);
  vec3 rd = normalize(worldAt(vUv, .5) - uEye), inv = 1. / (rd + vec3(1e-5)), a = (uC - uH - uEye) * inv, b = (uC + uH - uEye) * inv, mn = min(a, b), mx = max(a, b);
  float t0 = max(max(max(mn.x, mn.y), mn.z), 0.), t1 = min(min(min(mx.x, mx.y), mx.z), solidAt(vUv));   // clamp at the first solid thing
  if (t1 <= t0) return;
  float dt = max((t1 - t0) / float(uSteps), uH.y * .035), jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));   // fixed per pixel, so a still picture is still
  float t = t0 + dt * jit, c = dot(rd, uSunDir), T = 1., far = 0., w = 0.; vec3 L = vec3(0.);
  float ph = mix(hg(c, .55), hg(c, -.15), .45), soft = hg(c, .15);
  for (int i = 0; i < uSteps; i++){
    if (t >= t1) break;
    vec3 p = uEye + rd * t; float m = mass(p);
    if (m <= 0.){ t += dt * (m < -.12 ? 2. : 1.); continue; }          // empty air: stride over it
    float s = density(p, m) * uShape.z, len = min(dt, t1 - t);
    if (s > 1e-4){
      float od = 0., q = uH.y * (uSun > 2 ? .16 : .22), w1 = uSun > 2 ? 1.3 : 1.77;                                       // cloud between here and the sun; two samples stand for the same distance as three
      for (int j = 0; j < uSun; j++){ vec3 o = p + uSunDir * q; od += clamp(mass(o) * 4., 0., 1.) * uShape.z * q * w1; q *= uSun > 2 ? 2.1 : 3.; }
      float vis = sunVis(p, vec3(0.)), up = clamp((p.y - uC.y) / uH.y * .5 + .5, 0., 1.);
      vec3 sun = uSunCol * 1.12 * vis * (exp(-od) * ph * 1.5 + exp(-od * .3) * soft * .9) * uLit.x;   // direct, plus what has bounced around inside
      vec3 sky = mix(uAmb, mix(uHor, uTop, .35), .35) * mix(.55, 1.02, up) * uLit.y;
      float k = exp(-s * len); L += T * (1. - k) * (sun + sky); far += T * (1. - k) * t; w += T * (1. - k); T *= k;
      if (T < .012){ T = 0.; break; }                                   // nothing behind can be seen
    }
    t += dt;
  }
  if (w > 0.){ vec3 A = airThrough(rd * far / w); L = L * A + airLight(rd) * (1. - A) * w; }   // the haze of Pass 04 in front of the mist
  gl_FragColor = vec4(L, T);
}`;
const MIX_FS = /* glsl */ `
${DEPTH}
uniform sampler2D tDiffuse, tMist; uniform vec2 uLow; uniform float uK;
void main(){
  vec3 col = texture2D(tDiffuse, vUv).rgb; float z = solidAt(vUv), tot = 0., best = 1e9; vec4 sum = vec4(0.), near = vec4(0., 0., 0., 1.);
  vec2 g = vUv * uLow - .5, c = floor(g + .5), f = g - c;                 // low-resolution mist, taking only neighbours at the same depth
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    vec2 o = vec2(i, j), uv = (clamp(c + o, vec2(0.), uLow - 1.) + .5) / uLow, d = abs(f - o); vec4 m = texture2D(tMist, uv);
    float e = abs(min(solidAt(uv), 600.) - min(z, 600.)) / (.25 + .03 * min(z, 600.));
    float w = exp(-dot(d, d) * 1.1 - e * 2.);
    sum += m * w; tot += w; if (e < best){ best = e; near = m; }
  }
  vec4 m = tot > .02 ? sum / tot : near;
  gl_FragColor = vec4(mix(col, col * m.a + m.rgb, uK), 1.);
}`;

const SHIFT = new THREE.Vector3();

export class MistPass extends Pass {
  constructor(camera, tier, mobile) {
    super(); this.camera = camera; this.tierName = tier; this.k = 1; this.enabled = false; this.dead = false; this.slow = 0; this.last = 0; this.adaptive = true;
    const t0 = performance.now(), noise = noiseVolume(mobile ? 32 : 48); this.buildMs = performance.now() - t0;
    const shared = { tDepth: { value: null }, uInvPV: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() } };
    this.u = { ...U, ...shared, tNoise: { value: noise }, uC: { value: new THREE.Vector3() }, uH: { value: new THREE.Vector3(1, 1, 1) }, uWind: { value: new THREE.Vector3() }, uShape: { value: new THREE.Vector4(1, 1, 0, 0) }, uLit: { value: new THREE.Vector2(1, 1) }, uSteps: { value: 1 }, uSun: { value: 1 } };
    this.v = { ...shared, tDiffuse: { value: null }, tMist: { value: null }, uLow: { value: new THREE.Vector2(1, 1) }, uK: { value: 0 } };
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.march = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: MARCH_FS, depthTest: false, depthWrite: false }));
    this.blend = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.v, vertexShader: VS, fragmentShader: MIX_FS, depthTest: false, depthWrite: false }));
    this.w = this.h = 1; this.setTier(tier);
  }
  setTier(name) {
    const t = TIERS[this.tierName = name]; this.u.uSteps.value = t.steps; this.u.uSun.value = t.sun; this.setSize(this.w, this.h); // numbers only: no shader is rebuilt while someone scrolls
  }
  setSize(w, h) { this.w = w; this.h = h; const t = TIERS[this.tierName], s = Math.min(t.scale, Math.sqrt(t.max / (w * h))), x = Math.max(1, Math.round(w * s)), y = Math.max(1, Math.round(h * s)); this.rt.setSize(x, y); this.v.uLow.value.set(x, y); }
  /** p: scroll, T: intro seconds (-1 before it starts), still: reduced motion, so the wind stops. */
  update(p, T, still = false) {
    const b = this.dead ? null : bankAt(p, T); this.enabled = !!b; if (!b) { this.last = 0; return; }
    const d = BANKS[b[0]], wind = 43 + (b[0] === 'deck' ? T : still ? 0 : U.uTime.value);   // the dive runs on its own clock, so everyone sees the same shot
    this.u.uC.value.fromArray(d.c); this.u.uH.value.fromArray(d.h); this.u.uWind.value.fromArray(d.wind).multiplyScalar(wind).add(SHIFT.fromArray(d.at)); this.u.uLit.value.set(d.glow, d.ask); this.u.uShape.value.set(d.tile, d.open, d.sigma, d.floor);
    this.v.uK.value = this.k; this.u.uShape.value.z *= b[1]; this.u.uShape.value.y += (1 - b[1]) * .3;    // it thins and breaks up, rather than fading like a picture
    if (this.adaptive) this.govern();
  }
  /** On a machine that cannot keep up: first the cheaper version, then none. */
  govern() {
    const now = performance.now(), dt = now - this.last; this.last = now; if (dt > 1000) return;
    if (this.leaving) { this.k = Math.max(0, this.k - .12); if (!this.k) { this.dead = true; this.enabled = false; } return; }
    this.slow = dt > 45 ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow > 10) { this.slow = 0; if (this.tierName === 'full') this.setTier('light'); else this.leaving = true; }
  }
  /** Compile behind the loading screen, not at the first puff. */
  warm(renderer, write, read) { this.v.uK.value = 0; this.render(renderer, write, read); renderer.setRenderTarget(null); }   // leave the screen selected, as we found it
  render(renderer, write, read) {
    const c = this.camera; c.updateMatrixWorld(); this.u.uInvPV.value.multiplyMatrices(c.matrixWorld, c.projectionMatrixInverse); this.u.uEye.value.setFromMatrixPosition(c.matrixWorld);
    this.u.tDepth.value = read.depthTexture; renderer.setRenderTarget(this.rt); this.march.render(renderer);
    this.v.tDiffuse.value = read.texture; this.v.tMist.value = this.rt.texture; renderer.setRenderTarget(this.renderToScreen ? null : write); this.blend.render(renderer);
  }
}
