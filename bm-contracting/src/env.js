import * as THREE from 'three';
import { GREY, PASS } from './config.js';
import { microTexture } from './materials.js';

// Shared uniforms: every material references these same objects, so one
// update per frame re-lights the whole world.
export const U = {
  uP: { value: 0 }, uTime: { value: 0 }, uGrey: { value: GREY },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() },
  uFogCol: { value: new THREE.Color() },
  // exponential-squared fog, an approximation; the ridges need a longer range than the old flat plain
  uFogDen: { value: PASS.terrain ? .0036 : .0105 },
  uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() },
  uAir: { value: new THREE.Vector4(PASS.terrain ? .0064 : .014, 60, 150, 20) }, uAirMix: { value: new THREE.Vector3(1, 1, 1) },
  uDay: { value: 0 }, uNight: { value: 1 }, uLights: { value: 0 },
  uScanY: { value: -9 }, uScanOn: { value: 0 }, uFill: { value: 0 }, uPulse: { value: 0 }, uRain: { value: 0 },
  uPaintY: { value: 99 }, uPaintV: { value: 99 }, uScanR: { value: 0 },
  uStrip: { value: new THREE.Vector4(0, .1, 3, 0) }, uCardA: { value: new THREE.Vector4() }, uCardB: { value: new THREE.Vector4(1, 1, 0, 1) }, uMicroK: { value: 1 }, uMicro: { value: PASS.material ? microTexture() : null },
  uRed: { value: new THREE.Color(0xd0141e) }, uBlue: { value: new THREE.Color(0x1a63c4) },
};
U.uAirTop = U.uTop; U.uAirHor = U.uHor;  // the haze reads the sky's own colours
const AIR0 = U.uAir.value.x;

// Time of day keyed to scroll: moonlit → sunrise → full day → rain → clear → gold → dusk → night.
const K = [
  { p: .00, top: '#040c26', hor: '#1f3f78', amb: '#4d679a', sun: '#a9c4f2', elev: .55, az: 62, fog: '#132a55' },
  { p: .085, top: '#0c2150', hor: '#4a6cab', amb: '#5671a6', sun: '#a9c4f2', elev: .42, az: 66, fog: '#2f4c82' },
  { p: .13, top: '#4377b8', hor: '#f4cfae', amb: '#8291ad', sun: '#ffcf9c', elev: .34, az: 64, fog: '#c0afa8' },
  { p: .23, top: '#3f85cd', hor: '#d3e5f1', amb: '#8a9db6', sun: '#fff0dc', elev: .72, az: 46, fog: '#aec5d8' },
  { p: .53, top: '#3a80c9', hor: '#d3e5f1', amb: '#8a9db6', sun: '#fff0dc', elev: .85, az: 52, fog: '#aec5d8' },
  { p: .615, top: '#6d8096', hor: '#b5c1cc', amb: '#8c99a8', sun: '#7e868f', elev: .85, az: 50, fog: '#a4b1bd' },
  { p: .675, top: '#6d8096', hor: '#b9c5cf', amb: '#8c99a8', sun: '#8a9098', elev: .8, az: 46, fog: '#a9b6c1' },
  { p: .725, top: '#3b86d2', hor: '#d8e9f4', amb: '#8fa2ba', sun: '#fff1de', elev: .7, az: 38, fog: '#b0c8db' },
  { p: .815, top: '#3a6cae', hor: '#f8d3a2', amb: '#8d93a8', sun: '#ffd49a', elev: .36, az: 48, fog: '#d8c1a8' },
  { p: .865, top: '#1c356f', hor: '#e58f6c', amb: '#6d7cab', sun: '#e0a07c', elev: .16, az: 95, fog: '#6a6a8c' },
  { p: .915, top: '#0a1743', hor: '#53659f', amb: '#5a72ad', sun: '#8aa3dc', elev: .3, az: 74, fog: '#2b3f74' },
  { p: 1.0, top: '#050c28', hor: '#2f4688', amb: '#34457a', sun: '#3b538e', elev: .4, az: 66, fog: '#172a5c' },
].map((k) => ({ ...k, ...Object.fromEntries(['top', 'hor', 'amb', 'sun', 'fog'].map((c) => [c, new THREE.Color(k[c])])) }));

const ss = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
export { ss as smoothstep };
const lin = (a, b, x) => Math.min(Math.max((x - a) / (b - a), 0), 1);

export const nightness = (p) => 1 - ss(.09, .14, p) * (1 - ss(.835, .885, p));

export function applyEnvironment(p, time) {
  let i = 0;
  while (i < K.length - 2 && p > K[i + 1].p) i++;
  const a = K[i], b = K[i + 1], t = ss(0, 1, lin(a.p, b.p, p)), m = (x, y) => x + (y - x) * t;
  U.uTop.value.copy(a.top).lerp(b.top, t);
  U.uHor.value.copy(a.hor).lerp(b.hor, t);
  U.uAmb.value.copy(a.amb).lerp(b.amb, t);
  U.uSunCol.value.copy(a.sun).lerp(b.sun, t);
  U.uFogCol.value.copy(a.fog).lerp(b.fog, t);
  const az = m(a.az, b.az) * Math.PI / 180;
  U.uSunDir.value.set(Math.sin(az), m(a.elev, b.elev), Math.cos(az)).normalize();
  const n = nightness(p);
  U.uNight.value = n; U.uDay.value = 1 - n;
  U.uLights.value = Math.max(ss(.845, .91, p), .0);
  U.uScanY.value = -1 + 19 * lin(.115, .2, p);
  U.uScanOn.value = ss(.105, .12, p) * (1 - ss(.2, .225, p));
  U.uFill.value = lin(.425, .53, p);
  U.uRain.value = ss(.605, .635, p) * (1 - ss(.685, .71, p));
  // clear daylight air dims blue first; night and rain are neutral, rain is thicker
  const clear = (1 - U.uRain.value) * U.uDay.value; U.uAirMix.value.set(1 - .08 * clear, 1, 1 + .16 * clear); U.uAir.value.x = AIR0 * (1 + .5 * U.uRain.value);
  U.uPaintY.value = 17.6 - 19 * lin(.725, .82, p);
  U.uPaintV.value = 7.4 - 9 * lin(.735, .805, p);
  U.uScanR.value = 400;
  U.uP.value = p; U.uTime.value = time;
}
