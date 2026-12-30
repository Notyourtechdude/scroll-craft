import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { POST_FS } from './shaders.js';
import { MistPass } from './mist.js';
import { BlurPass } from './blur.js';
import { PASS, MIST, STAGE } from './config.js';

const SHADOWS = '.35';   // share of the tone curve's cut given back to deep shadows

export function createPost(renderer, scene, camera, { mobile, movers = [] }) {
  const composer = new EffectComposer(renderer);
  const base = new RenderPass(scene, camera); composer.addPass(base);
  let mist = null, blur = null;
  if (PASS.mist || PASS.blur) for (const rt of [composer.renderTarget1, composer.renderTarget2]) rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height); // both have to know where solid things are, so the scene's depth is kept
  if (PASS.mist) {
    mist = new MistPass(camera, MIST || (mobile ? 'light' : 'full'), mobile); mist.adaptive = !MIST; composer.addPass(mist);
  }
  if (PASS.blur) {
    blur = new BlurPass(camera, movers, mobile); composer.addPass(blur);
    const draw = base.render; base.render = function (r, write, read, ...a) { blur.depth = read.depthTexture; draw.call(this, r, write, read, ...a); };
  }
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), mobile ? .3 : .42, .6, 1.0);
  composer.addPass(bloom);
  const fx = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVel: { value: 0 }, uFade: { value: 0 }, uFlash: { value: 0 }, uImpact: { value: 0 }, uVig: { value: .5 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: POST_FS, defines: PASS.grade ? { GRADE: SHADOWS } : {},
  });
  composer.addPass(fx);
  composer.addPass(new OutputPass());
  /** Look at one step of the finish at a time: raw light, plus tone curve, plus grade. */
  const stage = (name) => { bloom.enabled = fx.enabled = name === 'grade'; if (blur) blur.dead = name !== 'grade'; renderer.toneMapping = name === 'raw' ? THREE.NoToneMapping : THREE.NeutralToneMapping; };
  if (STAGE !== 'grade') stage(STAGE);
  return {
    composer, mist, blur, fx, bloom, stage,
    setSize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h); },
    update(time, vel, fade, bloomK, flash = 0, impact = 0, vig = .5) {
      fx.uniforms.uTime.value = time;
      fx.uniforms.uVel.value = vel;
      fx.uniforms.uFade.value = fade;
      fx.uniforms.uFlash.value = flash;
      fx.uniforms.uImpact.value = impact;
      bloom.strength = (mobile ? .3 : .42) * bloomK;
      fx.uniforms.uVig.value = vig;
    },
  };
}
