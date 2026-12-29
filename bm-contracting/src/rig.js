import * as THREE from 'three';

// [progress, camera position, look-at target, scene shift].
// Shift slides the picture sideways (fraction of width) so the building never sits under the copy.
export const KEYS = [
  [0.000, [5, 4.5, 41], [0, 9.5, 0], .23],
  [0.075, [-2, 5, 34], [0, 8.8, 0], .24],
  [0.125, [15, 8, 24], [3, 8.5, 0], .19],
  [0.180, [22, 11, 11], [4, 9, 0], .15],
  [0.235, [13, 3.6, 15], [1, 3.0, 1], -.06],
  [0.285, [5, 1.9, 10.5], [-.5, 1.75, 1], -.15],
  [0.340, [-3.5, 1.7, 9.6], [0, 1.9, .5], -.15],
  [0.390, [9, 2.6, 13], [2, 3.4, 0], -.08],
  [0.435, [18, 8, 9], [6, 8.2, .5], .15],
  [0.490, [16, 10.5, 3.5], [6, 9.4, 0], .15],
  [0.540, [15, 18, 9], [3, 14.6, 0], 0],
  [0.590, [8, 24.5, 11.5], [.5, 15.8, 0], -.15],
  [0.645, [-4.5, 21, 11], [0, 15.6, 0], -.15],
  [0.690, [-13, 17.5, 19], [-1, 11, 0], -.1],
  [0.745, [3, 10, 30], [-3.5, 7.4, 0], .16],
  [0.800, [-12, 5.5, 29], [-5, 6.4, 0], .16],
  [0.850, [-6, 20, 42], [0, 11, -4], 0],
  [0.890, [0, 34, 60], [0, 19, -12], 0],
  [0.945, [16, 11, 36], [2, 8.6, 0], .15],
  [1.000, [12, 6.5, 33], [1, 8.8, 0], .16],
].map(([p, c, t, s]) => ({ p, c: new THREE.Vector3(...c), t: new THREE.Vector3(...t), s }));

const cr = (a, b, c, d, u) => {
  const u2 = u * u, u3 = u2 * u;
  return .5 * ((2 * b) + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3);
};

/** Writes camera position and target, returns the horizontal scene shift. */
export function sampleRig(p, outPos, outTgt) {
  let i = 0;
  while (i < KEYS.length - 2 && p > KEYS[i + 1].p) i++;
  const k1 = KEYS[i], k2 = KEYS[i + 1], k0 = KEYS[Math.max(i - 1, 0)], k3 = KEYS[Math.min(i + 2, KEYS.length - 1)];
  const u = THREE.MathUtils.clamp((p - k1.p) / (k2.p - k1.p), 0, 1);
  for (const a of ['x', 'y', 'z']) { outPos[a] = cr(k0.c[a], k1.c[a], k2.c[a], k3.c[a], u); outTgt[a] = cr(k0.t[a], k1.t[a], k2.t[a], k3.t[a], u); }
  const e = u * u * (3 - 2 * u);
  return k1.s + (k2.s - k1.s) * e;
}
