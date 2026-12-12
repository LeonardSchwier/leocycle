import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

export const BLOOM = { strength: 0.16, radius: 0.55, threshold: 1.6 };

export const GRADE = {
  uniforms: { tDiffuse: { value: null }, warmth: { value: 0.025 } },
  vertexShader: `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: `
uniform sampler2D tDiffuse;
uniform float warmth;
varying vec2 vUv;
void main() {
  vec4 colour = texture2D(tDiffuse, vUv);
  colour.rgb *= vec3(1.0 + warmth, 1.0, 1.0 - warmth);
  gl_FragColor = colour;
}`,
};

export class Finish {
  private composer: EffectComposer | null = null;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.Camera,
    enabled: boolean,
  ) {
    if (!enabled) return;
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), BLOOM.strength, BLOOM.radius, BLOOM.threshold));
    this.composer.addPass(new ShaderPass(GRADE));
    this.composer.addPass(new OutputPass());
  }

  get active() {
    return this.composer !== null;
  }

  resize(width: number, height: number, ratio: number) {
    this.composer?.setPixelRatio(ratio);
    this.composer?.setSize(width, height);
  }

  render(seconds: number) {
    if (this.composer) this.composer.render(seconds);
    else this.renderer.render(this.scene, this.camera);
  }

  stop() {
    this.composer?.renderTarget1.dispose();
    this.composer?.renderTarget2.dispose();
    this.composer?.passes.forEach((pass) => pass.dispose());
    this.composer = null;
  }
}
