// PASS 03 / moving light. The buildings are rigid, so the light moves and the surfaces stay put.
// One tall light card travels on a flat track outside the picture. It exists only as light: a sharp or
// blurred reflection depending on roughness, plus the soft light a card of that size and distance would add.
// Its place comes from scroll alone, so it stops when the reader stops and runs backwards when they scroll back.
import * as THREE from 'three';
import { U, smoothstep as ss } from './env.js';

/* Each sweep names the points its reflection starts and ends on, as seen from the camera path.
   plane: [heading of the track in degrees, distance from the building's centre]; half: card half width and height in metres. */
export const SWEEPS = [
  { name: 'columns', p: [.338, .408], from: [6.6, 1.5, 3.95], to: [-6.6, 1.5, 3.95], n: [0, 0, 1], plane: [0, 24], half: [.8, 7], y: 5, L: 9 },
  { name: 'wet roof', p: [.632, .692], from: [-6.5, 15.95, -.5], to: [6.5, 15.95, -.5], n: [0, 1, 0], plane: [180, 46], half: [2.2, 26], y: 30, L: 3.2 },
  { name: 'new facade', p: [.735, .838], from: [-8, 9, 4.4], to: [8, 9, 4.4], n: [0, 0, 1], plane: [0, 48], half: [1.1, 26], y: 14, L: 9 },
];
const P = new THREE.Vector3(), R = new THREE.Vector3(), N = new THREE.Vector3();

/** cam: the camera path itself, without pointer sway, so moving the pointer shifts the reflection as it would in life. */
export function setLightCard(p, cam, still = false) {
  const a = U.uCardA.value, s = still ? null : SWEEPS.find((q) => p > q.p[0] && p < q.p[1]);
  if (!s) { a.w = 0; return null; }
  const k = (p - s.p[0]) / (s.p[1] - s.p[0]), yaw = s.plane[0] * Math.PI / 180, out = [Math.sin(yaw), 0, Math.cos(yaw)];
  P.fromArray(s.from).lerp(N.fromArray(s.to), k); N.fromArray(s.n);
  R.copy(P).sub(cam).normalize().reflect(N);
  const t = (s.plane[1] - (P.x * out[0] + P.z * out[2])) / Math.max(R.x * out[0] + R.z * out[2], .05);
  a.set(P.x + R.x * t, s.y, P.z + R.z * t, s.L * ss(0, .22, k) * (1 - ss(.78, 1, k)));
  U.uCardB.value.set(s.half[0], s.half[1], yaw, U.uCardB.value.w);
  return s;
}
