import * as THREE from "three";

export const HORIZON = 0xd3e4f0;
export const SUN = new THREE.Vector3(60, 72, 45).normalize();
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

export function surroundings(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const generator = new THREE.PMREMGenerator(renderer);
  const room = new THREE.Scene();
  const dome = sky();
  const floor = new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x6c7254 }));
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
