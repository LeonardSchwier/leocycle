import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

export const BLOOM = { strength: 0.16, radius: 0.55, threshold: 1.6 };

export const GRADE = { warmth: 0.025, contrast: 1.1, saturation: 1.06 };

export const SHADE = { strength: 1.8, radius: 1.6, samples: 12, fade: [70, 140] as const };

const LIGHT = {
  vertexShader: `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: `
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform mat4 inverseProjection;
uniform float focal;
uniform vec2 resolution;
uniform float strength;
uniform float radius;
uniform vec2 fade;
uniform float warmth;
uniform float contrast;
uniform float saturation;
varying vec2 vUv;

vec3 viewAt(vec2 uv) {
  float depth = texture2D(tDepth, uv).r;
  vec4 view = inverseProjection * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
  return view.xyz / view.w;
}

float shade(vec3 here) {
  vec3 normal = normalize(cross(dFdx(here), dFdy(here)));
  float reach = radius * focal * 0.5 * resolution.y / max(-here.z, 0.1);
  if (reach < 1.0) return 1.0;
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float hidden = 0.0;
  for (int i = 0; i < ${SHADE.samples}; i++) {
    float share = (float(i) + 0.5) / ${SHADE.samples}.0;
    float angle = (float(i) + noise) * 2.39996323;
    vec2 offset = vec2(cos(angle), sin(angle)) * sqrt(share) * min(reach, 90.0) / resolution;
    vec3 towards = viewAt(vUv + offset) - here;
    float distance = length(towards);
    float facing = max(dot(normal, towards / max(distance, 0.0001)) - 0.08, 0.0);
    hidden += facing * (1.0 - smoothstep(radius * 0.6, radius * 1.6, distance));
  }
  float open = 1.0 - strength * hidden / ${SHADE.samples}.0;
  return mix(clamp(open, 0.0, 1.0), 1.0, smoothstep(fade.x, fade.y, -here.z));
}

void main() {
  vec4 colour = texture2D(tDiffuse, vUv);
  float depth = texture2D(tDepth, vUv).r;
  if (depth < 0.9999) colour.rgb *= shade(viewAt(vUv));
  float lum = dot(colour.rgb, vec3(0.2126, 0.7152, 0.0722));
  colour.rgb = max(mix(vec3(lum), colour.rgb, saturation), 0.0);
  colour.rgb = pow(colour.rgb / 0.18, vec3(contrast)) * 0.18;
  colour.rgb *= vec3(1.0 + warmth, 1.0, 1.0 - warmth);
  gl_FragColor = colour;
}`,
};

class LightPass extends Pass {
  private quad: FullScreenQuad;
  private material: THREE.ShaderMaterial;

  constructor(private camera: THREE.PerspectiveCamera) {
    super();
    this.material = new THREE.ShaderMaterial({
      ...LIGHT,
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        inverseProjection: { value: new THREE.Matrix4() },
        focal: { value: 1 },
        resolution: { value: new THREE.Vector2(1, 1) },
        strength: { value: SHADE.strength },
        radius: { value: SHADE.radius },
        fade: { value: new THREE.Vector2(...SHADE.fade) },
        warmth: { value: GRADE.warmth },
        contrast: { value: GRADE.contrast },
        saturation: { value: GRADE.saturation },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  setSize(width: number, height: number) {
    this.material.uniforms.resolution.value.set(width, height);
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const uniforms = this.material.uniforms;
    uniforms.tDiffuse.value = readBuffer.texture;
    uniforms.tDepth.value = readBuffer.depthTexture;
    uniforms.inverseProjection.value.copy(this.camera.projectionMatrixInverse);
    uniforms.focal.value = this.camera.projectionMatrix.elements[5];
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this.quad.dispose();
  }
}

export const PRESENT = { sharpen: 0.3 };

const presentShader = `
uniform sampler2D tDiffuse;
uniform vec2 source;
uniform vec2 target;
uniform float sharpen;
varying vec2 vUv;

vec3 linear(vec2 uv) {
  vec3 c = texture2D(tDiffuse, uv).rgb;
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
}

vec3 encoded(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

vec3 tap(vec2 uv) {
  vec2 spread = 0.25 / source;
  return 0.25 * (linear(uv + vec2(-spread.x, -spread.y)) + linear(uv + vec2(spread.x, -spread.y))
    + linear(uv + vec2(-spread.x, spread.y)) + linear(uv + vec2(spread.x, spread.y)));
}

void main() {
  vec2 pixel = 1.0 / target;
  vec3 centre = tap(vUv);
  vec3 north = linear(vUv + vec2(0.0, pixel.y));
  vec3 south = linear(vUv - vec2(0.0, pixel.y));
  vec3 east = linear(vUv + vec2(pixel.x, 0.0));
  vec3 west = linear(vUv - vec2(pixel.x, 0.0));
  vec3 low = min(centre, min(min(north, south), min(east, west)));
  vec3 high = max(centre, max(max(north, south), max(east, west)));
  vec3 sharp = centre + sharpen * (centre - 0.25 * (north + south + east + west));
  gl_FragColor = vec4(encoded(clamp(sharp, low, high)), 1.0);
}`;

class PresentPass extends Pass {
  private material: THREE.ShaderMaterial;
  private quad: FullScreenQuad;
  private target = new THREE.Vector2();

  constructor() {
    super();
    this.material = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, source: { value: new THREE.Vector2(1, 1) }, target: { value: new THREE.Vector2(1, 1) }, sharpen: { value: PRESENT.sharpen } },
      vertexShader: "varying vec2 vUv;\nvoid main() {\n  vUv = uv;\n  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}",
      fragmentShader: presentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  setSize(width: number, height: number) {
    this.material.uniforms.source.value.set(width, height);
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    renderer.getDrawingBufferSize(this.target);
    this.material.uniforms.target.value.copy(this.target);
    this.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this.quad.dispose();
  }
}

export class Finish {
  private composer: EffectComposer | null = null;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    options: { light: boolean; bloom: boolean },
  ) {
    if (!options.light && !options.bloom) return;
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(new LightPass(camera));
    if (options.bloom) this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), BLOOM.strength, BLOOM.radius, BLOOM.threshold));
    this.composer.addPass(new OutputPass());
    this.composer.addPass(new PresentPass());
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
