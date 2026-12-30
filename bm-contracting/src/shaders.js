import { PBR } from './materials.js';
import { AIR } from './air.js';
import { PASS } from './config.js';
export const NOISE = /* glsl */ `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a * vn(p); p *= 2.03; a *= .5; } return s; }
`;

/* One light model for everything: hemisphere ambient, sun, and an analytic shadow cast by the
   main block and the villa (ray against two boxes), so no shadow map is needed. */
export const LIGHT = /* glsl */ `
uniform vec3 uSunDir, uSunCol, uAmb, uFogCol;
uniform float uFogDen, uGrey, uDay, uTime, uP, uRain;
float boxHit(vec3 ro, vec3 rd, vec3 lo, vec3 hi){
  vec3 inv = 1. / (rd + vec3(1e-5)), a = (lo - ro) * inv, b = (hi - ro) * inv;
  vec3 mn = min(a, b), mx = max(a, b);
  float n = max(max(mn.x, mn.y), mn.z), f = min(min(mx.x, mx.y), mx.z);
  return f - max(n, 0.);
}
float sunVis(vec3 p, vec3 n){
#ifdef STUDIO
  return 1.;
#endif
  vec3 o = p + n * .12;
  float a = boxHit(o, uSunDir, vec3(-6.9, 3.25, -4.2), vec3(6.9, 15.75, 4.2));
  float b = boxHit(o, uSunDir, vec3(-22.9, 0., -6.9), vec3(-14.7, 6.3, .8));
  return 1. - max(smoothstep(0., .7, a), smoothstep(0., .7, b)) * .88;
}
vec3 shade(vec3 alb, vec3 n, vec3 p){
  float hemi = n.y * .5 + .5;
  vec3 amb = uAmb * mix(.62, 1.12, hemi) + vec3(.16, .13, .1) * uDay * (1. - hemi);
  return alb * (amb + uSunCol * 1.12 * max(dot(n, uSunDir), 0.) * sunVis(p, n));
}
${PASS.air ? `${AIR}
vec3 fogged(vec3 col, vec3 p){
  vec3 v = p - cameraPosition, T = airThrough(v);
  return col * T + airLight(normalize(v)) * (1. - T);
}` : `vec3 fogged(vec3 col, vec3 p){
  float d = length(p - cameraPosition) * uFogDen;
  return mix(col, uFogCol, 1. - exp(-d * d));
}`}
vec4 greyView(vec3 n, float k){
  if (uGrey < 1.5) return vec4(vec3(k), 1.);
  float l = .3 + .7 * max(dot(n, normalize(vec3(-.55, .5, .62))), 0.);
  return vec4(vec3(l * .5), 1.);
}
`;

export const SURFACE = `
#ifdef USE_PBR
${PBR}
#endif
`;

/* ---------------------------------------------------------------- sky */
export const SKY_VS = /* glsl */ `
varying vec3 vDir;
void main(){ vDir = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }`;
export const SKY_FS = /* glsl */ `
uniform vec3 uTop, uHor, uSunCol, uFogCol, uSunDir; uniform float uNight, uTime, uGrey, uRain;
varying vec3 vDir;
${NOISE}${PASS.air ? AIR : ''}
void main(){
  if (uGrey > .5){ gl_FragColor = vec4(vec3(.86), 1.); return; }
  vec3 d = normalize(vDir);
  float h = d.y;
${PASS.air ? `  // the same function the haze uses; the sky itself looks as it did
  vec3 col = airLight(d) + uSunCol * pow(max(dot(d, uSunDir), 0.), 1400.) * 1.6 * (1. - uRain);` : `  vec3 col = mix(uHor, uTop, pow(clamp(h, 0., 1.), .5));
  col = mix(col, uFogCol, smoothstep(.10, -.02, h));
  float s = max(dot(d, uSunDir), 0.);
  col += uSunCol * (pow(s, 1400.) * 1.6 * (1. - uRain) + pow(s, 24.) * .22 + pow(s, 4.) * .07);`}
  if (h > .02){
    float c = fbm(d.xz / (h + .16) * 1.1 + uTime * .006);
    float veil = smoothstep(.46, .8, c) * smoothstep(.02, .22, h);
    col = mix(col, mix(uHor, vec3(1.), .25) * mix(1., .35, uNight), veil * mix(.42, .7, uRain) * mix(1., .35, uNight));
  }
  vec3 q = d * 140., c = floor(q);
  float r = fract(sin(dot(c, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float tw = .6 + .4 * sin(uTime * 2. + r * 40.);
  col += vec3(.75, .86, 1.) * step(.9965, r) * smoothstep(.5, 1., 1. - length(fract(q) - .5) * 1.6) * tw * uNight * smoothstep(.05, .35, h) * 1.8;
  gl_FragColor = vec4(col, 1.);
}`;

/* ------------------------------------------------------------ terrain */
// before Pass 01: one displaced plane with a gentle undulation
export const TERRAIN_OLD_VS = /* glsl */ `
varying vec3 vW, vN; varying float vG;
${NOISE}
float height(vec2 p){ return (fbm(p * .05) - .35) * 3. * smoothstep(12., 40., length(p)); }
void main(){
  vec3 pos = position; pos.y = height(pos.xz);
  float e = 1.2;
  vN = normalize(vec3(height(pos.xz - vec2(e, 0.)) - height(pos.xz + vec2(e, 0.)), 2. * e, height(pos.xz - vec2(0., e)) - height(pos.xz + vec2(0., e))));
  vG = 0.; vW = pos;
  gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.);
}`;
// Pass 01: baked tiles; aN = shared-field normal + gully depth
export const TERRAIN_VS = /* glsl */ `
attribute vec4 aN; varying vec3 vW, vN; varying float vG;
void main(){ vN = aN.xyz; vG = aN.w; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
export const TERRAIN_FS = /* glsl */ `
uniform vec3 uRed, uBlue; uniform float uScanR, uNight; uniform sampler2D uDetail; uniform float uHasDetail;
varying vec3 vW, vN; varying float vG;
${NOISE}${LIGHT}
void main(){
  vec3 n = normalize(vN);
  if (uGrey > .5){ gl_FragColor = greyView(n, .42); return; }
  float r = length(vW.xz), steep = 1. - n.y;
  // small detail lives in a tiling surface map, not in the mesh
  vec4 d1 = texture2D(uDetail, vW.xz * .045), d2 = texture2D(uDetail, (vW.xz + vW.y * .7) * .013 + .37);
  float rock = smoothstep(.07, .24, steep + (d2.a - .5) * .12) * smoothstep(1.5, 9., vW.y);
  vec2 dn = ((d1.xy - .5) * .5 + (d2.xy - .5) * .9) * mix(.22, 1.15, rock) * uHasDetail;
  n = normalize(n + vec3(dn.x, 0., dn.y));
  vec3 sand = mix(vec3(.50, .41, .30), vec3(.60, .50, .38), fbm(vW.xz * .08));
  vec3 stone = mix(vec3(.27, .215, .18), vec3(.43, .345, .28), d2.a);
  stone = mix(stone, vec3(.50, .40, .31), smoothstep(.45, .6, vn(vec2(vW.y * .23 + d2.a * 2., 3.))) * .35);
  vec3 alb = mix(sand, stone, rock) * (.86 + .28 * d1.a);
  alb *= 1. - vG * .42;
  // paved apron round the plot
  float pad = max(abs(vW.x + 5.) - 21., abs(vW.z - 3.) - 13.5);
  float paved = 1. - smoothstep(-.15, .15, pad);
  vec2 j = abs(fract(vW.xz / 3.) - .5); float joint = smoothstep(.485, .5, max(j.x, j.y));
  alb = mix(alb, vec3(.44, .43, .41) * (.9 + .2 * fbm(vW.xz * .9)) * (1. - joint * .3), paved);
  alb *= 1. - uRain * .38;
  vec3 col = shade(alb, n, vW);
  // survey contours: the one graphic layer on the ground, fading out before the ridges
  float f = vW.y * 1.4 + .37, aa = max(fwidth(f), 1e-4);
  float line = (1. - smoothstep(0., aa * 1.5, abs(fract(f + .5) - .5))) * (1. - smoothstep(.2, .5, aa)) * (1. - paved);
  col += mix(vec3(.0), vec3(.10, .26, .62), uNight) * line * smoothstep(150., 60., r) * .55;
  float ring = exp(-pow((r - uScanR) / 1.6, 2.)) * step(uScanR, 170.);
  col += (uRed * 1.9 + .12) * ring;
  gl_FragColor = vec4(fogged(col, vW), 1.);
}`;

/* --------------------------------------------- instanced, scroll-timed */
// aMode 0 grow up · 1 scale in · 2 unroll along x · 3 flip over
export const BUILD_VS = /* glsl */ `
uniform float uP; uniform vec2 uDeath; uniform vec3 uOffset;
attribute float aBirth, aDur, aMode, aRnd, aFresh; attribute vec3 aCol; attribute vec4 aSurf;
varying vec4 vSurf; varying vec3 vN, vW, vCol; varying vec2 vUv, vDim; varying float vEdge, vRnd, vFresh, vT;
float eo(float x){ return 1. - pow(1. - x, 3.); }
void main(){
  float t = clamp((uP - aBirth) / aDur, 0., 1.), death = smoothstep(uDeath.x, uDeath.y, uP);
  float e = eo(t) * (1. - death);
  vec3 p = position, nr = normal, sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)), s = sc;
  if (aMode < .5){ p.y = (p.y + .5) * e - .5; s.y *= e; }
  else if (aMode < 1.5){ p *= e; s *= e; }
  else if (aMode < 2.5){ p.x = (p.x + .5) * e - .5; s.x *= e; }
  else {
    float a = e * 3.14159265, c = cos(a), q = sin(a);
    p.yz = mat2(c, q, -q, c) * (p.yz * sc.yz) / sc.yz; nr.yz = mat2(c, q, -q, c) * nr.yz;
    p.y += q * .5 / sc.y * sc.z; e = 1.;
  }
  vec4 w = instanceMatrix * vec4(p, 1.); w.xyz += uOffset;
  vW = w.xyz; vN = normalize(mat3(instanceMatrix) * (nr / (sc * sc)));
  vec3 an = abs(normal);
  vDim = an.x > .5 ? s.zy : (an.y > .5 ? s.xz : s.xy);
  vUv = uv; vCol = aCol; vSurf = aSurf; vRnd = aRnd; vFresh = aFresh; vT = t;
  vEdge = max((t > 0. && t < 1.) ? pow(1. - t, 1.4) : 0., death * (1. - death) * 4.);
  gl_Position = e < .0005 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * w;
}`;

/* New work: jackets, wraps, membrane, props, town, trees */
export const PLAIN_FS = /* glsl */ `
uniform vec3 uRed, uBlue; uniform float uKind, uLights, uGloss;
varying vec3 vN, vW, vCol; varying vec2 vUv, vDim; varying float vEdge, vRnd, vFresh, vT;
varying vec4 vSurf;
${NOISE}${LIGHT}${SURFACE}
void main(){
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  if (uGrey > .5){ gl_FragColor = greyView(n, .34); return; }
  vec3 V = normalize(cameraPosition - vW), alb = vCol;
  float gloss = uGloss;
  if (uKind > .5 && uKind < 1.5){            // town: painted boxes with small windows
    vec2 wp = vec2((abs(n.x) > .5 ? vW.z : vW.x) * .62, vW.y * .55), cell = floor(wp), fr = fract(wp);
    float win = step(.28, fr.x) * step(fr.x, .72) * step(.3, fr.y) * step(fr.y, .74) * step(abs(n.y), .5);
    float near = 1. - smoothstep(60., 190., length(vW - cameraPosition));
    alb = mix(alb, vec3(.12, .15, .19), win * mix(.45, .85, near));
    vec3 c = shade(alb, n, vW) + vec3(1., .74, .42) * win * step(h21(cell + vRnd * 37.), .42) * max(uLights, (1. - uDay) * .55) * 1.1;
    c *= mix(.72, 1., smoothstep(-.5, 3.5, vW.y));
    gl_FragColor = vec4(fogged(c, vW), 1.); return;
  }
#ifdef USE_PBR
  {
    float r = vSurf.x, metal = vSurf.y, layer = vSurf.z, coat = 0.;
    vec2 m = vUv * vDim, e = min(vUv, 1. - vUv) * vDim; vec3 n0 = n;
    vec4 s = layer < -.5 ? vec4(0., 0., 0., .5) : micro(m, layer);
    n = bump(n, vW, m, s.xy); r += s.z;
    if (uKind > 1.5 && uKind < 2.5){                    // fibre: two tow directions catch the light in turn, epoxy on top
      vec3 up = abs(n0.y) > .9 ? vec3(1., 0., 0.) : vec3(0., 1., 0.), side = normalize(cross(up, n0)); up = cross(n0, side);
      vec3 H = normalize(V + uSunDir); float along = mix(dot(H, side), dot(H, up), s.w);
      alb *= mix(.62, 1.25, s.w) * mix(.75, 1.9, pow(max(1. - along * along, 0.), 10.)); coat = 1.;
    }
    if (uKind > 2.5 && uKind < 3.5){                    // membrane: laps, then a film of rain water
      alb *= 1. - .35 * (1. - smoothstep(.03, .07, e.y)); alb *= .92 + .16 * vn(vW.xz * 7.);
      vec2 g = vW.xz * 2.3, id = floor(g); float ph = fract(uTime * .9 + h21(id)); vec2 c = fract(g) - .5 - (vec2(h21(id + 3.), h21(id + 7.)) - .5) * .5;
      float d = length(c), rg = smoothstep(.05, 0., abs(d - ph * .42)) * (1. - ph), film = uRain * smoothstep(.3, .62, fbm(vW.xz * .9) + .12);
#ifdef USE_CARD                                          // far away a ring is thinner than a pixel and would only sparkle
      rg *= 1. - smoothstep(.04, .14, sqrt(length(dFdx(g)) * length(dFdy(g)))) * uCardB.w;
#endif
      n = normalize(mix(n, n0, film) + vec3(c.x, 0., c.y) / max(d, .05) * rg * uRain * .5);
      r = mix(r, .12, film); alb *= 1. - .45 * uRain;
    }
    if (uKind > 3.5){                                   // paving: worn cement tile out, glazed tile in
      vec3 worn = mix(vec3(.36, .32, .27), vec3(.24, .21, .18), vn(vW.xz * 1.7 + vRnd * 9.));
      float ck = smoothstep(.02, .0, abs(vn(vW.xz * 1.6 + vRnd * 31.) - .5)) * step(.45, vRnd), fresh = step(.5, vT);
      alb = mix(mix(worn, vec3(.06), ck), vCol, fresh); r = mix(.88, r, fresh);
    }
    if (vSurf.w > .5){                                  // hands, clamps and base plates: only the top of a rail and the ends rub
      float touch = max(smoothstep(.55, .95, n0.y) * smoothstep(.35, .8, vn(m * vec2(.9, 1.1) * vec2(4., 1.6) + vRnd * 7.)), 1. - smoothstep(.0, .09, e.y));
      float bare = smoothstep(.52, .60, touch * .62 + s.w * .34 + .12 * vn(m * 60.));
      alb = mix(alb, vec3(.50, .49, .48), bare); metal = mix(metal, 1., bare); r = mix(r, .34, bare);
    }
    r = clamp(r, .04, 1.);
    vec3 col = surface(alb, r, metal, n, V, vW);
    if (coat > .5) col = col * .94 + specular(vec3(.04), .20, n0, V, vW, sunVis(vW, n0));
    float ed = 1. - smoothstep(0., .035, min(e.x, e.y));
    col = mix(col, uBlue * 1.1 + ed * .4, clamp(vEdge * (.35 + ed), 0., .8));
    gl_FragColor = vec4(fogged(col, vW), 1.); return;
  }
#endif
  if (uKind > 1.5 && uKind < 2.5){           // carbon fibre: 2x2 twill at strip scale
    vec2 q = vUv * vDim * 24.; float tw = step(.5, fract((floor(q.x) + floor(q.y)) * .25));
    alb *= mix(.75, 1.45, tw); gloss = .55;
  }
  if (uKind > 2.5 && uKind < 3.5){           // roof membrane: lap joints and rain beads
    vec2 q = min(vUv, 1. - vUv) * vDim;
    alb *= 1. - .35 * (1. - smoothstep(.03, .07, q.y));
    alb *= .92 + .16 * vn(vW.xz * 7.);
    vec2 g = vW.xz * 2.3, id = floor(g); float ph = fract(uTime * .9 + h21(id)); vec2 c = fract(g) - .5 - (vec2(h21(id + 3.), h21(id + 7.)) - .5) * .5;
    float d = length(c), rg = smoothstep(.05, 0., abs(d - ph * .42)) * (1. - ph);
    n = normalize(n + vec3(c.x, 0., c.y) / max(d, .05) * rg * uRain * .9);
    gloss = mix(gloss, 1.1, uRain); alb *= 1. - .3 * uRain;
  }
  if (uKind > 3.5){                          // paving: worn tile, flipped to a new one
    vec3 worn = mix(vec3(.36, .32, .27), vec3(.24, .21, .18), vn(vW.xz * 1.7 + vRnd * 9.));
    float ck = smoothstep(.02, .0, abs(vn(vW.xz * 1.6 + vRnd * 31.) - .5)) * step(.45, vRnd);
    alb = mix(mix(worn, vec3(.06), ck), vCol, step(.5, vT)); gloss *= step(.5, vT);
  }
  vec3 col = shade(alb, n, vW);
  vec3 R = reflect(-V, n); float fres = pow(1. - max(dot(n, V), 0.), 4.);
  col += (uAmb * .8 + uSunCol * .3) * gloss * (fres * .9 + .06) * smoothstep(-.1, .6, R.y);
  col += uSunCol * pow(max(dot(R, uSunDir), 0.), 48.) * gloss * .9 * sunVis(vW, n) * uDay;
  vec2 q = min(vUv, 1. - vUv) * vDim; float ed = 1. - smoothstep(0., .035, min(q.x, q.y));
  col = mix(col, uBlue * 1.1 + ed * .4, clamp(vEdge * (.35 + ed), 0., .8));   // brand-blue leading edge while it is being placed
  gl_FragColor = vec4(fogged(col, vW), 1.);
}`;

/* Existing building fabric: stains, hairline cracks and spalls, then the paint front */
export const WALL_FS = /* glsl */ `
uniform vec3 uRed, uBlue; uniform float uScanY, uScanOn, uFill, uPulse, uPaintY, uPaintV, uNight;
varying vec3 vN, vW, vCol; varying vec2 vUv, vDim; varying float vEdge, vRnd, vFresh, vT;
${NOISE}${LIGHT}${SURFACE}
void main(){
  vec3 n = normalize(vN);
  if (uGrey > .5){ gl_FragColor = greyView(n, .34); return; }
  vec3 an = abs(n);
  vec2 q = an.x > .5 ? vW.zy + 40. : (an.y > .5 ? vW.xz + 80. : vW.xy);
  bool up = an.y > .5;
  float villa = step(vW.x, -12.), front = mix(uPaintY, uPaintV, villa);
  float cover = smoothstep(-.12, .12, vW.y - front + (fbm(q * vec2(2.6, 1.1)) - .5) * .8);
  // tired render
  float blot = fbm(q * .55), run = fbm(q * vec2(2.4, .16) + 7.), fine = vn(q * 11.);
  vec3 old = mix(vec3(.60, .53, .43), vec3(.45, .395, .33), smoothstep(.25, .72, blot));
  old = mix(old, vec3(.27, .245, .215), smoothstep(.47, .78, run) * (up ? .35 : .62));
  old *= .9 + .2 * fine;
  float dmgMask = 1. - vFresh;
  // spalled patches with rusted steel, then mortar once repaired
  float sp = smoothstep(.70, .725, fbm(q * .9 + 21.)) * dmgMask * (up ? 0. : 1.);
  float bars = smoothstep(.36, .5, abs(fract(q.x * 2.1) - .5)) + smoothstep(.40, .5, abs(fract(q.y * 1.3) - .5));
  vec3 spc = mix(vec3(.33, .30, .27), vec3(.34, .13, .05), clamp(bars, 0., 1.));
  float mended = smoothstep(0., .06, uFill - (.15 + .7 * vn(q * .3 + 4.)));
  old = mix(old, mix(spc, vec3(.60, .60, .59), mended), sp);
  // hairlines: warped iso-lines of low-frequency noise, localised by a second field
  vec2 wq = q + (vec2(fbm(q * 1.9), fbm(q * 1.9 + 9.2)) - .5) * 1.3;
  float cf = abs(vn(wq * .62 + 3.1) - .5), ca = fwidth(cf) + 1e-4;
  float cm = smoothstep(.50, .64, vn(q * .33 + 17.)) * dmgMask * (up ? 0. : 1.);
  float cr = (1. - smoothstep(.004, .010 + ca, cf)) * cm;
  old = mix(old, mix(vec3(.10, .085, .075), vec3(.63, .63, .62), mended), cr * .85);
  vec3 fresh = vec3(.55, .56, .57) * (.93 + .14 * fine);
  vec3 before = mix(old, fresh, vFresh);
  // finished coat
  vec3 coat = vCol * (.975 + .05 * fine);
  vec3 alb = mix(before, coat, cover);
  alb *= 1. - uRain * .22 * (1. - cover);
  float ao = up ? 1. : mix(.80, 1., smoothstep(0., .55, vUv.y * vDim.y)) * mix(.84, 1., smoothstep(0., .45, (1. - vUv.y) * vDim.y));
#ifdef USE_PBR
  // render, mortar and paint share one plaster relief; only the binder at the surface changes the shine
  vec4 ms = micro(q, 0.); vec3 Tq = an.x > .5 ? vec3(0., 0., 1.) : vec3(1., 0., 0.), Bq = up ? vec3(0., 0., 1.) : vec3(0., 1., 0.);
  vec3 nb = normalize(n + (Tq * ms.x + Bq * ms.y) * mix(1.3, .55, cover));
  float wetFront = exp(-pow((vW.y - front - .1) * 2.6, 2.)) * step(-1., front);
  float rough = mix(mix(.92, .90, vFresh), .62, cover) + ms.z; rough = mix(rough, .30, max(wetFront * .8, uRain * .45 * (1. - cover)));
  vec3 col = surface(alb, clamp(rough, .05, 1.), 0., nb, normalize(cameraPosition - vW), vW) * ao;
#else
  vec3 col = shade(alb, n, vW) * ao;
#endif
  float wet = exp(-pow((vW.y - front - .1) * 2.6, 2.)) * step(-1., front);
#ifndef USE_PBR
  col += (uAmb * .22 + uSunCol * .10) * wet;
#endif
  // diagnosis: the scan line lights what it finds
  float seen = smoothstep(.0, -1.2, vW.y - uScanY) * uScanOn * (1. - mended);
  col = mix(col, uRed * 1.5 + .05, clamp(cr * (seen + uPulse), 0., 1.));
  col = mix(col, uRed * .75, sp * (seen * .45 + uPulse * .5));
  col += uRed * 1.6 * exp(-pow((vW.y - uScanY) * 9., 2.)) * uScanOn;
  col = mix(col, uBlue * 1.1, clamp(vEdge * .8, 0., .75));
  gl_FragColor = vec4(fogged(col, vW), 1.);
}`;

/* -------------------------------------------------------------- windows */
export const GLASS_FS = /* glsl */ `
#ifndef USE_PBR
uniform vec3 uTop, uHor;
#endif
uniform float uLights, uNight, uPaintY, uPaintV;
varying vec3 vN, vW, vCol; varying vec2 vUv, vDim; varying float vEdge, vRnd, vFresh, vT;
${NOISE}${LIGHT}${SURFACE}
void main(){
  vec3 n = normalize(vN);
  if (uGrey > .5){ gl_FragColor = greyView(n, .30); return; }
  vec3 V = normalize(cameraPosition - vW), R = reflect(-V, n);
  float fres = .10 + .9 * pow(1. - max(dot(n, V), 0.), 4.);
  float front = mix(uPaintY, uPaintV, step(vW.x, -12.)), clean = smoothstep(-.3, .3, vW.y - front);
  vec3 sky = mix(uHor, uTop, clamp(R.y * 1.2 + .1, 0., 1.));
  vec3 col = mix(vec3(.035, .05, .07) * (.5 + uDay), sky, fres * mix(.45, .95, clean));
  float dirt = smoothstep(.35, .8, fbm(vW.xy * vec2(1.7, .7) + vW.z * 1.7)) * (1. - clean);
  col = mix(col, vec3(.40, .36, .30) * (uAmb + uSunCol * .3), dirt * .55);
  vec2 q = min(vUv, 1. - vUv) * vDim, m = abs(vUv - .5) * vDim;
  float frame = max(1. - smoothstep(.05, .065, min(q.x, q.y)), 1. - smoothstep(.022, .035, m.x));
  col = mix(col, shade(mix(vec3(.42, .39, .34), vec3(.10, .17, .33), clean), n, vW), frame);
#ifdef USE_PBR
  {
    float vis = sunVis(vW, n), edge = min(q.x, q.y);
    // two air-glass faces: 8% at normal incidence. Dirt is a rough diffuse film lying on top.
    vec3 pane = vec3(.030, .042, .055) * (.4 + uDay) + specular(vec3(.08), .04, n, V, vW, vis);
    pane = mix(pane, surface(vec3(.40, .36, .30), .9, 0., n, V, vW), dirt * .55);
#ifdef SWATCH
    edge = 9.; frame = 0.;
#endif
    vec3 bar = surface(mix(vec3(.42, .39, .34), vec3(.10, .17, .33), clean), mix(.75, .36, clean), 0., n, V, vW);
    vec3 seal = surface(vec3(.022), .86, 0., n, V, vW);
    float gasket = (1. - smoothstep(.074, .080, edge)) * (1. - frame);
    col = mix(mix(pane, seal, gasket), bar, frame); frame = max(frame, gasket);
  }
#endif
  float dim = step(.86, vRnd) * uNight * (1. - uLights);
  float lit = max(step(vRnd, .74) * uLights, dim * .6);
  col = mix(col, vec3(1., .72, .40) * (.62 + .5 * fract(vRnd * 7.3)) * (.75 + .25 * vUv.y), lit * (1. - frame) * .92);
  gl_FragColor = vec4(fogged(col, vW), 1.);
}`;

/* --------------------------------------------------------- hero cracks */
export const CRACK_VS = /* glsl */ `
attribute vec4 aC; varying vec3 vW; varying vec4 vC;
void main(){ vC = aC; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
export const CRACK_FS = /* glsl */ `
uniform vec3 uRed; uniform float uScanY, uScanOn, uFill, uPulse, uPaintY;
varying vec3 vW; varying vec4 vC;   // along, across, order, width
${NOISE}${LIGHT}
void main(){
  if (uGrey > .5) discard;
  float w = (.30 + .30 * vn(vec2(vC.x * 34., vC.z * 91.))) * (1. - pow(vC.x, 3.) * .75);
  float a = abs(vC.y), aa = fwidth(vC.y);
  float core = 1. - smoothstep(w - aa, w + aa, a);
  float k = clamp((uFill * 1.35 - vC.z * .85) / .45, 0., 1.);
  float filled = smoothstep(.02, -.02, vC.x - k * 1.05);
  float seen = smoothstep(0., -.8, vW.y - uScanY) * uScanOn + uPulse;
  vec3 dark = vec3(.030, .024, .022);
  vec3 col = mix(dark, uRed * 1.7 + .06, clamp(seen, 0., 1.));
  float head = exp(-pow((vC.x - k * 1.05) * 26., 2.)) * step(.001, k) * step(k, .995);
  vec3 resin = shade(vec3(.66, .67, .68), vec3(.8, .1, .6), vW);
  col = mix(col, resin, filled); col = mix(col, vec3(.10, .42, 1.) * 1.7, head);
  float halo = (1. - smoothstep(0., 1., a)) * (clamp(seen, 0., 1.) * (1. - filled) * .38 + head * .5);
  float gone = smoothstep(.1, -.1, vW.y - uPaintY);
  float alpha = max(core * mix(1., .9, filled), halo) * gone;
  if (alpha < .01) discard;
  gl_FragColor = vec4(fogged(col, vW), alpha);
}`;

/* --------------------------------------------- line work: rebar, rain */
export const BARS_VS = /* glsl */ `
attribute vec2 aK; varying vec2 vK; varying vec3 vW;
void main(){ vK = aK; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
export const BARS_FS = /* glsl */ `
uniform float uP, uGrey; uniform vec3 uCol, uHead; varying vec2 vK; varying vec3 vW;
void main(){
  if (uGrey > .5) discard;
  float t = (uP - vK.x) / .035; if (vK.y > t) discard;
  gl_FragColor = vec4(mix(uCol, uHead, smoothstep(.22, 0., t - vK.y)), 1.);
}`;
export const RAIN_VS = /* glsl */ `
uniform float uTime, uRain; uniform vec3 uCenter; attribute vec2 aS; varying float vA;
void main(){
  vec3 p = position; float sp = 26. + aS.x * 12.;
  p.y -= uTime * sp; p.x += uTime * 3.;
  p = uCenter + mod(p - uCenter + vec3(22., 14., 22.), vec3(44., 28., 44.)) - vec3(22., 14., 22.);
  // dry under the roof
  float under = step(abs(p.x), 7.) * step(abs(p.z), 4.6) * step(p.y, 15.9);
  p += vec3(-.08, .75, 0.) * aS.y;
  vA = uRain * (.25 + .5 * aS.x) * (1. - under) * step(aS.x, uRain * 1.2);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
export const RAIN_FS = /* glsl */ `
uniform vec3 uHor; varying float vA; void main(){ if (vA < .01) discard; gl_FragColor = vec4(mix(uHor, vec3(1.), .55), vA * .6); }`;

/* ------------------------------------------------------------ particles */
export const PART_VS = /* glsl */ `
uniform float uTime, uPix, uVel; uniform vec3 uRO, uRD, uCenter;
attribute float aSeed, aSize; varying float vA, vSeed;
void main(){
  vec3 p = position; float t = uTime * .06;
  p += vec3(sin(t * 3. + aSeed * 40.) * 1.4 + t * 2., sin(t * 2.3 + aSeed * 23.) * 1.1, cos(t * 2.7 + aSeed * 31.) * 1.4);
  p = uCenter + mod(p - uCenter + vec3(50., 24., 50.), vec3(100., 48., 100.)) - vec3(50., 24., 50.);
  vec3 oc = p - uRO; float tt = max(dot(oc, uRD), 0.); vec3 d = p - (uRO + uRD * tt); float dist = length(d);
  p += normalize(d + 1e-4) * smoothstep(6., 0., dist) * 4.;
  vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
  float dd = -mv.z; vA = smoothstep(70., 8., dd) * smoothstep(1., 4., dd) * (.3 + .7 * fract(aSeed * 7.1)); vSeed = aSeed;
  gl_PointSize = aSize * uPix * (1. + abs(uVel) * 1.5) * (46. / max(dd, 1.));
}`;
export const PART_FS = /* glsl */ `
uniform vec3 uColA; uniform float uGrey, uDay, uRain; varying float vA, vSeed;
void main(){
  if (uGrey > .5) discard;
  float a = smoothstep(.5, 0., length(gl_PointCoord - .5)) * vA * mix(.8, .5, uDay) * (1. - uRain);
  gl_FragColor = vec4(uColA, a);
}`;

/* ---------------------------------------------------------------- post */
export const POST_FS = /* glsl */ `
uniform sampler2D tDiffuse; uniform float uTime, uVel, uFade, uFlash, uImpact, uVig;
varying vec2 vUv;
#ifdef GRADE
vec3 openShadows(vec3 c){   // the tone curve takes .04 off every channel, which sinks deep shadows; give part of it back to them only
  float x = max(min(c.r, min(c.g, c.b)), 0.), off = x < .08 ? x - 6.25 * x * x : .04;
  return c + off * GRADE * (1. - smoothstep(.03, .22, max(c.r, max(c.g, c.b))));   // the same amount in all three, so greys stay grey
}
#endif
void main(){
  vec2 c = vUv - .5; float r2 = dot(c, c);
  vec2 uv = .5 + c * (1. + r2 * uVel * .18);
  float ca = (.0006 + abs(uVel) * .009) * (r2 * 3.2 + .1);
#ifdef GRADE
  ca = 0.;                                                        // no colour fringes: edges and signs stay clean
#endif
  vec3 col;
  if (uImpact > .002){
    vec3 acc = vec3(0.);
    for (int i = 0; i < 8; i++){
      vec2 u2 = .5 + (uv - .5) * (1. - float(i) / 7. * uImpact * .24);
      acc += vec3(texture2D(tDiffuse, u2 + c * ca).r, texture2D(tDiffuse, u2).g, texture2D(tDiffuse, u2 - c * ca).b);
    }
    col = acc / 8.;
  } else col = vec3(texture2D(tDiffuse, uv + c * ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - c * ca).b);
  col *= 1. - smoothstep(.35, 1.05, length(c) * 1.3) * uVig;
#ifdef GRADE
  col = openShadows(col);
#endif
  float g = fract(sin(dot(uv * 900. + fract(uTime) * 61., vec2(12.9898, 78.233))) * 43758.5453);
  col += (g - .5) * .012 * (.4 + dot(col, vec3(.33)));
  gl_FragColor = vec4(col * uFade + uFlash * vec3(.92, .95, 1.), 1.);
}`;

/* ------------------------------------------- light columns: intro, map */
export const BEAM_VS = /* glsl */ `
varying float vY; varying vec3 vN2, vWp;
void main(){ vY = position.y; vec4 w = modelMatrix * vec4(position, 1.); vWp = w.xyz; vN2 = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;
export const BEAM_FS = /* glsl */ `
uniform float uI, uTime; uniform vec3 uCol; varying float vY; varying vec3 vN2, vWp;
void main(){
  float rim = pow(abs(dot(normalize(vN2), normalize(cameraPosition - vWp))), 1.6);
  float a = rim * pow(1. - vY, 1.3) * uI * (.8 + .2 * sin(vY * 40. - uTime * 9.));
  gl_FragColor = vec4(uCol * a, a);
}`;
