// PASS 06 / motion blur. Streaks what really moves across the screen, and keeps the building readable.
// The movement is worked out, not guessed: every pixel's depth gives its place in the world, and last frame's camera says
// where that place was on screen. The cradles also move by themselves, so they are drawn with their own movement.
// Length is speed times a fixed shutter time, so 30 and 60 frames a second look the same. Nothing is kept from older pictures.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/* shutter: seconds open (half of a 60th). cap: longest streak, as a share of the picture's height. subject: the same for the building.
   taps: samples along the streak. */
export const BLUR = { shutter: 1 / 120, cap: .035, subject: .0025, taps: { desktop: 13, phone: 7 } };
const BOXES = [[[-8.4, .12, -5.2], [8.4, 20, 7.2]], [[-23.6, .12, -6], [-14, 8.5, 5]]];   // the building with its cradles, and the villa; not the ground under them
const TELEPORT = 600;                                          // metres a second: faster than this is a cut, not a move

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const LIMIT = /* glsl */ `
uniform float uK, uAspect, uCap, uSubject;
vec2 limit(vec2 now, vec4 was, float cap){     // movement in screen widths and heights, no longer than cap
  if (was.w < .05) return vec2(0.);
  vec2 v = (now - (was.xy / was.w * .5 + .5)) * uK; float l = length(v * vec2(uAspect, 1.)); return l > cap ? v * cap / l : v;
}`;
const VEL_FS = /* glsl */ `
${LIMIT}
uniform sampler2D tDepth; uniform mat4 uInvPV, uBack; uniform vec3 uEye, uBox[4]; varying vec2 vUv;
void main(){
  vec4 n = vec4(vec3(vUv, texture2D(tDepth, vUv).r) * 2. - 1., 1.), w = uInvPV * n; w /= w.w;
  bool ours = false; for (int i = 0; i < 4; i += 2) if (all(greaterThan(w.xyz, uBox[i])) && all(lessThan(w.xyz, uBox[i + 1]))) ours = true;
  gl_FragColor = vec4(limit(vUv, uBack * n, ours ? uSubject : uCap), length(w.xyz - uEye), 1.);
}`;
const MOVE_VS = /* glsl */ `
uniform mat4 uPrevPV; uniform vec3 uNow, uWas; varying vec4 vNow, vWas; varying vec3 vP;
void main(){ vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.); vP = p.xyz + uNow; vNow = projectionMatrix * viewMatrix * vec4(vP, 1.); vWas = uPrevPV * vec4(p.xyz + uWas, 1.); gl_Position = vNow; }`;
const MOVE_FS = /* glsl */ `
${LIMIT}
uniform sampler2D tDepth; uniform mat4 uInvPV; uniform vec3 uEye; uniform float uOmit; varying vec4 vNow, vWas; varying vec3 vP;
void main(){
  vec2 uv = vNow.xy / vNow.w * .5 + .5; vec4 w = uInvPV * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2. - 1., 1.); float d = length(vP - uEye);
  if (d > length(w.xyz / w.w - uEye) + .04) discard;                 // something stands in front of it
  gl_FragColor = vec4(uOmit > .5 ? vec2(0.) : limit(uv, vWas, uSubject), d, 1.);
}`;
const GATHER_FS = /* glsl */ `
uniform sampler2D tDiffuse, tVel; uniform vec2 uSize; varying vec2 vUv;
void main(){
  vec4 c = texture2D(tDiffuse, vUv), m = texture2D(tVel, vUv); float px = length(m.xy * uSize);
  if (px < .75) { gl_FragColor = c; return; }                         // still: the very same pixel, untouched
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5, tot = 1.; vec3 sum = c.rgb;
  for (int i = 0; i < TAPS; i++){
    float t = (float(i) + .5 + j * .9) / float(TAPS) - .5; vec2 uv = vUv + m.xy * t; if (uv != clamp(uv, 0., 1.)) continue;
    vec4 s = texture2D(tVel, uv);
    float front = smoothstep(.02, .08, (m.z - s.z) / m.z), reach = clamp(length(s.xy * uSize) / max(abs(t) * px * 2., .5) - .5, 0., 1.);
    float w = 1. - front * (1. - reach);                              // a nearer thing that did not sweep across here must not leak in
    sum += texture2D(tDiffuse, uv).rgb * w; tot += w;
  }
  gl_FragColor = vec4(sum / tot, c.a);
}`;

const probe = new THREE.Vector4(), at = new THREE.Vector3(), inv = new THREE.Matrix4();
export class BlurPass extends Pass {
  /** movers: [{ meshes, offset, omit }]. omit draws a thing whose own movement is not known as still, so it stays sharp. */
  constructor(camera, movers, mobile) {
    super(); this.camera = camera; this.enabled = false; this.depth = null; this.dead = false; this.slow = 0; this.adaptive = true; this.ready = false; this.speed = 0; this.w = this.h = 1;
    this.pv = new THREE.Matrix4(); this.prev = new THREE.Matrix4(); this.eye = new THREE.Vector3();
    const lim = { uK: { value: 0 }, uAspect: { value: 1 }, uCap: { value: BLUR.cap }, uSubject: { value: BLUR.subject }, tDepth: { value: null }, uInvPV: { value: new THREE.Matrix4() }, uEye: { value: new THREE.Vector3() } };
    this.u = { ...lim, uBack: { value: new THREE.Matrix4() }, uBox: { value: BOXES.flat().map((e) => new THREE.Vector3(...e)) } };
    const flat = { vertexShader: VS, depthTest: false, depthWrite: false };
    this.vel = new FullScreenQuad(new THREE.ShaderMaterial({ ...flat, uniforms: this.u, fragmentShader: VEL_FS }));
    this.g = { tDiffuse: { value: null }, tVel: { value: null }, uSize: { value: new THREE.Vector2(1, 1) } };
    this.gather = new FullScreenQuad(new THREE.ShaderMaterial({ ...flat, uniforms: this.g, fragmentShader: GATHER_FS, defines: { TAPS: mobile ? BLUR.taps.phone : BLUR.taps.desktop } }));
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.prevPV = { value: new THREE.Matrix4() };
    this.movers = movers.map(({ meshes, offset = new THREE.Vector3(), omit }) => {
      const was = { value: offset.clone() }, mat = new THREE.ShaderMaterial({ uniforms: { ...lim, uPrevPV: this.prevPV, uNow: { value: offset }, uWas: was, uOmit: { value: omit ? 1 : 0 } }, vertexShader: MOVE_VS, fragmentShader: MOVE_FS, depthTest: false, depthWrite: false });
      const copies = meshes.map((m) => { const c = new THREE.InstancedMesh(m.geometry, mat, m.count); c.instanceMatrix = m.instanceMatrix; c.frustumCulled = false; this.scene.add(c); return [c, m]; }); return { copies, offset, was };
    });
  }
  setSize(w, h) { this.w = w; this.h = h; this.rt.setSize(w, h); this.g.uSize.value.set(w, h); this.cut(); }
  /** A jump, not a movement: the next frame starts afresh. */
  cut() { this.ready = false; }
  /** Call once a frame when the camera is in place. dt: seconds since the last frame. k: 0 leaves the frame sharp. */
  update(dt, k = 1) {
    const c = this.camera; c.updateMatrixWorld(); this.prev.copy(this.pv); this.pv.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const gone = at.setFromMatrixPosition(c.matrixWorld).distanceTo(this.eye); this.eye.copy(at); this.enabled = false; this.speed = 0;
    const live = this.ready && !this.dead && k > 0 && dt > 1e-4 && dt < .1 && gone / dt < TELEPORT; this.ready = true;
    if (live) {
      const u = this.u, asp = this.w / this.h; inv.multiplyMatrices(c.matrixWorld, c.projectionMatrixInverse); u.uInvPV.value.copy(inv); u.uBack.value.multiplyMatrices(this.prev, inv); u.uEye.value.copy(this.eye); u.uK.value = BLUR.shutter / dt * k; u.uAspect.value = asp; this.prevPV.value.copy(this.prev);
      for (const d of [3, 12, 60, 900]) for (const x of [-.9, 0, .9]) for (const y of [-.9, 0, .9]) { // is anything moving enough to see?
        at.set(x, y, .5).applyMatrix4(inv).sub(this.eye).normalize().multiplyScalar(d).add(this.eye); probe.set(at.x, at.y, at.z, 1).applyMatrix4(this.prev); if (probe.w > .05) this.speed = Math.max(this.speed, Math.hypot((x - probe.x / probe.w) * asp, y - probe.y / probe.w) * .5 * u.uK.value * this.h);
      }
      this.enabled = this.speed > .75; if (this.enabled && this.adaptive) this.govern(dt);
    }
    this.pend = this.movers.map((m) => m.offset.clone());
  }
  settle() { this.movers.forEach((m, i) => m.was.value.copy(this.pend[i])); } // after the picture is drawn
  govern(dt) { this.slow = dt >= .045 ? this.slow + 1 : Math.max(0, this.slow - 1); if (this.slow > 10) this.dead = true; } // too slow for a luxury: sharp for the rest of the visit
  warm(renderer, write, read) { this.render(renderer, write, read); renderer.setRenderTarget(null); }
  render(renderer, write, read) {
    this.u.tDepth.value = this.depth; renderer.setRenderTarget(this.rt); this.vel.render(renderer);
    let any = false; for (const m of this.movers) for (const [c, o] of m.copies) { c.visible = o.visible && (!o.parent || o.parent.visible); any ||= c.visible; }
    if (any) { const a = renderer.autoClear; renderer.autoClear = false; renderer.render(this.scene, this.camera); renderer.autoClear = a; }
    this.g.tDiffuse.value = read.texture; this.g.tVel.value = this.rt.texture; renderer.setRenderTarget(this.renderToScreen ? null : write); this.gather.render(renderer);
  }
}
