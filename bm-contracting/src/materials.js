// PASS 02 / physically based materials.
// One surface = [roughness, metalness, micro layer, contact wear]. Roughness is perceptual (alpha = r^2).
// Colours passed to the shaders are linear albedo, or F0 when metalness is 1.
import * as THREE from 'three';

export const LAYERS = ['plaster', 'zinc', 'twill', 'grain'];
export const TILE_M = [1.2, .4, .16, .25];      // metres covered by one repeat of each layer
export const SURF = {
  paint: [.62, 0, 0, 0],      // satin masonry paint on render
  powder: [.36, 0, 3, 0],     // powder-coated steel, never handled
  handled: [.36, 0, 3, 1],    // the same coat on rails, clamps and bases: worn to steel at contact edges
  zinc: [.40, 1, 1, 0],       // hot-dip galvanised steel
  rubber: [.86, 0, 3, 0],     // rollers, castors, gaskets
  bitumen: [.80, 0, 3, 0],    // roof membrane, dry
  carbon: [.42, 0, 2, 0],     // fibre under a separate epoxy coat
  mortar: [.90, 0, 0, 0],
  tile: [.28, 0, 3, 0],       // slip-resistant glaze, it is outdoor paving
  foam: [.74, 0, 3, 0],
  glass: [.04, 0, -1, 0],
  leaf: [.70, 0, -1, 0],
};
export const ZINC = [.62, .64, .66], RUBBER = [.022, .022, .024];

/* Packed micro-surface array, 256 x 256 x 4 layers, RGBA8, DATA (never colour):
   R,G = tangent-space slope of the surface, 128 = flat, 127 steps = slope 1, +G towards +v
   B   = roughness offset, 128 = none, full range = +-0.5     A = value: cavity, or fibre direction for twill */
export function microTexture() {
  const S = 256, L = LAYERS.length, d = new Uint8Array(S * S * 4 * L);
  const hash = (x, y, s) => { let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695040); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const noise = (x, y, f, s) => {
    const u = x / S * f, v = y / S * f, i = Math.floor(u), j = Math.floor(v); let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
    const g = (p, q) => hash(((p % f) + f) % f, ((q % f) + f) % f, s);
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b;
  };
  const byte = (v) => Math.min(Math.max(Math.round(v), 0), 255);
  const put = (l, x, y, sx, sy, r, v) => { const k = (l * S * S + y * S + x) * 4; d[k] = byte(128 + sx * 127); d[k + 1] = byte(128 + sy * 127); d[k + 2] = byte(128 + r * 255); d[k + 3] = byte(v * 255); };
  // heights in metres, so slopes are true to scale
  const field = (l, height, rough) => {
    const h = new Float32Array(S * S), t = TILE_M[l] / S; let lo = 1e9, hi = -1e9;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const v = height(x, y); h[y * S + x] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const at = (x, y) => h[((y + S) % S) * S + (x + S) % S];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const v = (at(x, y) - lo) / (hi - lo);
      put(l, x, y, (at(x - 1, y) - at(x + 1, y)) / (2 * t), (at(x, y - 1) - at(x, y + 1)) / (2 * t), rough(v, x, y), v);
    }
  };
  field(0, (x, y) => .0022 * noise(x, y, 12, 1) + .0016 * noise(x, y, 40, 2) + .0009 * noise(x, y, 110, 3), (v) => (.5 - v) * .12);
  // zinc: crystal facets about 25 mm across, each tilted a little and with its own polish
  const C = 16;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S * C, v = y / S * C; let best = 9, bi = 0, bj = 0;
    for (let j = Math.floor(v) - 1; j <= Math.floor(v) + 1; j++) for (let i = Math.floor(u) - 1; i <= Math.floor(u) + 1; i++) {
      const a = (i + C) % C, b = (j + C) % C, q = Math.hypot(i + hash(a, b, 11) - u, j + hash(a, b, 12) - v); if (q < best) { best = q; bi = a; bj = b; }
    }
    put(1, x, y, (hash(bi, bj, 13) - .5) * .06, (hash(bi, bj, 14) - .5) * .06, (hash(bi, bj, 15) - .5) * .20, hash(bi, bj, 16));
  }
  // 2x2 twill, 5 mm tows, 20 mm repeat
  const T = 32;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S * T, v = y / S * T, i = Math.floor(u), j = Math.floor(v), warp = ((i - j) % 4 + 4) % 4 < 2;
    put(2, x, y, warp ? (u - i - .4375) * .5 : 0, warp ? 0 : (v - j - .4375) * .5, 0, warp ? 1 : 0);
  }
  field(3, (x, y) => .00022 * noise(x, y, 28, 21) + .00016 * noise(x, y, 80, 22), (v) => (.5 - v) * .08);
  const t = new THREE.DataArrayTexture(d, S, S, L);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/* Appended to LIGHT when the pass is on. */
export const PBR = /* glsl */ `
uniform highp sampler2DArray uMicro; uniform float uMicroK; uniform vec3 uTop, uHor;
#ifdef STUDIO
uniform vec4 uStrip;   // azimuth, half width, radiance
#endif
// Reflected width of a strip light. Integrated along the strip, the GGX lobe is (1 + x^2)^-1.5 with
// x = angle / (2 alpha), whose running integral is x / sqrt(1 + x^2): exact for a strip, tails included.
float lobe(float x){ return .5 * x / sqrt(1. + x * x); }
float boxBlur(float x, float hw, float a){ float k = .5 / a; return lobe((x + hw) * k) - lobe((x - hw) * k); }
#ifdef USE_CARD
uniform vec4 uCardA, uCardB;   // centre, radiance | half width, half height, heading, 1 = filter to the pixel
float cardSeen(vec3 p, vec3 d){                         // the block and the villa can stand in the way
  float a = boxHit(p + d * .12, d, vec3(-6.9, 3.25, -4.2), vec3(6.9, 15.75, 4.2)), b = boxHit(p + d * .12, d, vec3(-22.9, 0., -6.9), vec3(-14.7, 6.3, .8));
  return 1. - max(smoothstep(0., .7, a), smoothstep(0., .7, b));
}
// The reflected ray meets the card's plane; the lobe has spread to 2 alpha t by then. A pixel covering more
// of the card than that is averaged over its own footprint, so a thin strip far away dims, never sparkles.
float cardMirror(vec3 R, float a, vec3 p){
  vec3 N = vec3(sin(uCardB.z), 0., cos(uCardB.z)), S = vec3(N.z, 0., -N.x);
  float rn = dot(R, N), t = dot(uCardA.xyz - p, N) / max(rn, .02); vec3 q = p + R * t - uCardA.xyz;
  vec2 h = vec2(dot(q, S), q.y), w = fwidth(h) * .4 * uCardB.w;
  return boxBlur(h.x, uCardB.x, sqrt(a * a * t * t + w.x * w.x)) * boxBlur(h.y, uCardB.y, sqrt(a * a * t * t * .25 + w.y * w.y)) * smoothstep(.02, .12, rn);
}
float cardLight(vec3 p, vec3 n){                        // irradiance / pi, far-field: card area seen from p
  vec3 d = uCardA.xyz - p; float r2 = dot(d, d); d *= inversesqrt(r2);
  float area = 4. * uCardB.x * uCardB.y;
  return uCardA.w * area * max(dot(n, d), 0.) * max(dot(d, vec3(sin(uCardB.z), 0., cos(uCardB.z))), 0.) / (3.14159265 * (r2 + area)) * cardSeen(p, d);
}
#endif
// Radiance reflected from the surroundings, blurred to the width of the GGX lobe.
vec3 envRad(vec3 R, float a, vec3 p){
  float s = 1.5 * a + .004;
#ifdef STUDIO                                          // neutral room, two vertical light strips
    float az = atan(R.x, R.z), el = asin(clamp(R.y, -1., 1.));
    float d1 = mod(az - uStrip.x + 3.14159265, 6.2831853) - 3.14159265, d2 = mod(az - uStrip.x - 2.2 + 3.14159265, 6.2831853) - 3.14159265;
    float v = boxBlur(el - .2, .75, a * .5);
    return vec3(mix(.10, .30, smoothstep(-.5 - s, .5 + s, R.y)) + v * (boxBlur(d1, uStrip.y, a) * uStrip.z + boxBlur(d2, uStrip.y, a) * uStrip.z * .4));
#else
#ifdef USE_AIR                                          // water and glass mirror the same hazy sky
  vec3 sky = mix(airLight(R), mix(uHor, uTop, .42), smoothstep(.12, .8, s));
#else
  vec3 sky = mix(mix(uHor, uTop, sqrt(clamp(R.y, 0., 1.))), mix(uHor, uTop, .42), smoothstep(.12, .8, s));
#endif
  vec3 ground = vec3(.42, .39, .34) * (uAmb * .8 + uSunCol * max(uSunDir.y, 0.) * .8);
  vec3 c = mix(ground, sky, smoothstep(-s - .02, s + .02, R.y));
  float under = smoothstep(0., .7, boxHit(p + R * .05, R, vec3(-6.9, 3.25, -4.2), vec3(6.9, 15.75, 4.2)));
  c = mix(c, uAmb * .22, under);                       // the block hides the sky from what stands under it
#ifdef USE_CARD
  if (uCardA.w > .001) c += uCardA.w * cardMirror(R, a, p) * cardSeen(p, R);
#endif
  return c;
#endif
}
vec3 envBRDF(vec3 F0, float r, float nv){               // split-sum fit, Karis 2014
  vec4 q = r * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04);
  float k = min(q.x * q.x, exp2(-9.28 * nv)) * q.x + q.y;
  vec2 ab = vec2(-1.04, 1.04) * k + q.zw; return F0 * ab.x + ab.y;
}
vec3 specular(vec3 F0, float r, vec3 n, vec3 V, vec3 p, float vis){
  float a = max(r * r, .0016), nv = clamp(dot(n, V), .001, 1.), nl = max(dot(n, uSunDir), 0.);
  vec3 c = envRad(reflect(-V, n), a, p) * envBRDF(F0, r, nv);
  float b = max(a, .02); vec3 h = normalize(V + uSunDir); float nh = max(dot(n, h), 0.), d = nh * nh * (b * b - 1.) + 1.;
  float D = b * b / (3.14159265 * d * d), G = .5 / max(mix(2. * nl * nv, nl + nv, b), 1e-3);
  vec3 F = F0 + (1. - F0) * pow(1. - max(dot(h, V), 0.), 5.);
  // shade() treats uSunCol * 1.12 as irradiance / pi, hence the pi here
  return c + uSunCol * 1.12 * 3.14159265 * nl * vis * min(D * G * F, vec3(8.));
}
vec3 surface(vec3 alb, float r, float metal, vec3 n, vec3 V, vec3 p){
  float vis = sunVis(p, n), hemi = n.y * .5 + .5;
  vec3 amb = uAmb * mix(.62, 1.12, hemi) + vec3(.16, .13, .1) * uDay * (1. - hemi);
  vec3 dif = alb * (1. - metal) * (amb + uSunCol * 1.12 * max(dot(n, uSunDir), 0.) * vis);
#ifdef USE_CARD
  if (uCardA.w > .001) dif += alb * (1. - metal) * cardLight(p, n);
#endif
  return dif + specular(mix(vec3(.04), alb, metal), r, n, V, p, vis);
}
vec4 micro(vec2 m, float layer){                         // m in metres
  float t = layer < .5 ? 1.2 : layer < 1.5 ? .4 : layer < 2.5 ? .16 : .25;
  vec4 s = texture(uMicro, vec3(m / t, layer));
  return vec4((s.xy * 255. - 128.) / 127. * uMicroK, (s.z * 255. - 128.) / 255. * uMicroK, s.w);
}
// Tangent frame from screen derivatives of position and surface metres: right for any mesh or rotation.
vec3 bump(vec3 n, vec3 p, vec2 m, vec2 slope){
  vec3 a = cross(dFdy(p), n), b = cross(n, dFdx(p)); vec2 u = dFdx(m), v = dFdy(m);
  vec3 T = a * u.x + b * v.x, B = a * u.y + b * v.y;
  float k = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
  return normalize(n + (T * slope.x + B * slope.y) * k);
}
`;
