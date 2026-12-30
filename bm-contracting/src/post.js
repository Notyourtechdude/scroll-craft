import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { POST_FS } from './shaders.js';
import { MistPass } from './mist.js';
import { PASS, MIST } from './config.js';

export function createPost(renderer, scene, camera, { mobile }) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  let mist = null;
  if (PASS.mist) { // the mist has to know where solid things are, so the scene's depth is kept
    for (const rt of [composer.renderTarget1, composer.renderTarget2]) rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height);
    mist = new MistPass(camera, MIST || (mobile ? 'light' : 'full'), mobile); mist.adaptive = !MIST; composer.addPass(mist);
  }
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), mobile ? .3 : .42, .6, 1.0);
  composer.addPass(bloom);
  const fx = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVel: { value: 0 }, uFade: { value: 0 }, uFlash: { value: 0 }, uImpact: { value: 0 }, uVig: { value: .5 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: POST_FS,
  });
  composer.addPass(fx);
  composer.addPass(new OutputPass());
  return {
    composer, mist,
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
