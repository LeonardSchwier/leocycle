import * as THREE from "three";
import skyUrl from "./assets/sky.webp";

export const HORIZON = 0xd3e4f0;
export const SUN = new THREE.Vector3(0.5547, 0.7415, 0.3775).normalize();
export const SUN_COLOUR = new THREE.Color(1, 0.91, 0.76);
export const DAYLIGHT = {
  sky: 2.6,
  sun: 6,
  ambient: 0.84,
  exposure: 0.82,
  horizon: new THREE.Color(0.17, 0.21, 0.26).multiplyScalar(2.6 * 1.18),
  lowest: THREE.MathUtils.degToRad(-10),
};
const RADIUS = 2600;

const vertex = `
varying vec3 vDirection;
void main() {
  vDirection = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragment = `
uniform vec3 horizon;
uniform vec3 zenith;
uniform vec3 sun;
varying vec3 vDirection;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float billow(vec2 p) {
  float total = 0.0;
  float weight = 0.5;
  for (int i = 0; i < 5; i++) {
    total += weight * noise(p);
    p = p * 2.03 + 17.0;
    weight *= 0.5;
  }
  return total;
}
void main() {
  vec3 direction = normalize(vDirection);
  float up = max(direction.y, 0.0);
  vec3 colour = mix(horizon, zenith, pow(min(up * 1.6, 1.0), 0.6));
  float toward = max(dot(direction, sun), 0.0);
  colour += vec3(1.0, 0.82, 0.55) * (pow(toward, 900.0) * 3.0 + pow(toward, 18.0) * 0.22);
  vec2 sheet = direction.xz / (up + 0.16) * 1.3;
  float body = billow(sheet);
  float cover = smoothstep(0.48, 0.72, body) * smoothstep(0.02, 0.2, up);
  float lit = smoothstep(0.5, 0.85, billow(sheet + sun.xz * 0.12));
  colour = mix(colour, mix(vec3(1.0), vec3(0.72, 0.77, 0.86), lit), cover * 0.92);
  gl_FragColor = vec4(colour, 1.0);
  #include <colorspace_fragment>
}`;

const photo = `
uniform sampler2D picture;
uniform float intensity;
uniform float lowest;
uniform vec3 sun;
uniform vec3 sunColour;
uniform vec3 haze;
uniform float sunDisc;
varying vec3 vDirection;
void main() {
  vec3 direction = normalize(vDirection);
  float elevation = asin(clamp(direction.y, -1.0, 1.0));
  vec2 uv = vec2(atan(direction.z, direction.x) * 0.15915494 + 0.5, clamp((elevation - lowest) / (1.5707963 - lowest), 0.002, 0.998));
  vec3 colour = texture2D(picture, uv).rgb * intensity;
  colour = mix(colour, haze, (1.0 - smoothstep(-0.02, 0.09, direction.y)) * 0.85);
  float toward = max(dot(direction, sun), 0.0);
  colour += sunColour * (smoothstep(0.99996, 0.99999, toward) * sunDisc + pow(toward, 400.0) * 1.5 + pow(toward, 24.0) * 0.12) * intensity;
  gl_FragColor = vec4(colour, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function sky(): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: { horizon: { value: new THREE.Color(HORIZON) }, zenith: { value: new THREE.Color(0x3d7fcb) }, sun: { value: SUN } },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 32, 20), material);
  mesh.renderOrder = -2;
  return mesh;
}

export function skyPicture(onLoad: (texture: THREE.Texture) => void, onError?: () => void): THREE.Texture {
  const texture = new THREE.TextureLoader().load(skyUrl, onLoad, undefined, onError);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

export function photoSky(picture: THREE.Texture, sunDisc = 40): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: photo,
    uniforms: {
      picture: { value: picture },
      intensity: { value: DAYLIGHT.sky },
      lowest: { value: DAYLIGHT.lowest },
      sun: { value: SUN },
      sunColour: { value: SUN_COLOUR },
      haze: { value: DAYLIGHT.horizon },
      sunDisc: { value: sunDisc },
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 48, 24), material);
  mesh.renderOrder = -2;
  return mesh;
}

export function surroundings(renderer: THREE.WebGLRenderer, picture: THREE.Texture | null = null, ground = 0x6c7254): THREE.WebGLRenderTarget {
  const generator = new THREE.PMREMGenerator(renderer);
  const room = new THREE.Scene();
  const dome = picture ? photoSky(picture, 0) : sky();
  const floor = new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(ground).multiplyScalar(picture ? DAYLIGHT.sky * 0.32 : 1) }));
  floor.position.y = -20;
  room.add(dome, floor);
  const target = generator.fromScene(room, 0.02, 1, RADIUS * 2);
  for (const mesh of [dome, floor]) {
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  }
  generator.dispose();
  return target;
}
