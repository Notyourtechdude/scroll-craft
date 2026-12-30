// PASS 04 / distance haze.
// An approximation, not a scattering simulation: one exponential law for light lost on the way to the eye, thinning
// with height, and for the light gained along the way the colour the existing sky already has in that direction.
// So a hill far enough away turns into exactly the sky behind it, and the glow round the sun carries on across the land.
// It assumes one bounce and evenly lit air: no shadows or shafts in the haze.
export const AIR = /* glsl */ `
#define USE_AIR
uniform vec3 uAirTop, uAirHor, uAirMix;   // the sky's own two colours; how strongly red, green, blue are dimmed
uniform vec4 uAir;                        // density per metre at the ground, clear radius, height it thins over, softness
vec3 airLight(vec3 d){                    // the sky without its sun disc, clouds and stars
  vec3 c = mix(uAirHor, uAirTop, pow(clamp(d.y, 0., 1.), .5));
  c = mix(c, uFogCol, smoothstep(.10, -.02, d.y));
  float s = max(dot(d, uSunDir), 0.);
  return c + uSunCol * (pow(s, 24.) * .22 + pow(s, 4.) * .07);
}
vec3 airThrough(vec3 v){                  // share of light that survives the trip v, camera to surface
  float L = length(v), x = L - uAir.y, k2 = uAir.w * uAir.w;
  float run = .5 * (x + sqrt(x * x + k2)) - .5 * (-uAir.y + sqrt(uAir.y * uAir.y + k2));   // metres of haze beyond the clear site
  float k = v.y / uAir.z, thin = exp(-max(cameraPosition.y, 0.) / uAir.z) * (abs(k) < 1e-3 ? 1. : (1. - exp(-k)) / k);
  return exp(-uAirMix * uAir.x * run * thin);
}
`;
