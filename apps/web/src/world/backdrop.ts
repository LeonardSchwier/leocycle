import * as THREE from "three";
import { seeded } from "./path";
import { DAYLIGHT, SUN } from "./sky";

const vertex = `
varying vec3 vPlace;
void main() {
  vPlace = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragment = `
uniform vec3 body;
uniform vec3 snow;
uniform vec3 horizon;
uniform float haze;
uniform float height;
uniform float radius;
uniform float snowy;
uniform vec3 sun;
varying vec3 vPlace;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float total = 0.0;
  float weight = 0.5;
  for (int i = 0; i < 4; i++) {
    total += weight * noise(p);
    p = p * 2.07 + 13.0;
    weight *= 0.5;
  }
  return total;
}
void main() {
  float around = atan(vPlace.z, vPlace.x) * radius;
  float rise = clamp(vPlace.y / height, -1.0, 1.0);
  vec2 spot = vec2(around / 70.0, vPlace.y / 45.0);
  float grain = fbm(spot);
  float drift = sin(around / 125.0) * vPlace.y * 0.32;
  float gully = fbm(vec2((around + drift + grain * 46.0) / 40.0, vPlace.y / 65.0));
  float facing = (fbm(spot + vec2(0.35, 0.0)) - fbm(spot - vec2(0.35, 0.0))) * sign(dot(normalize(vec2(vPlace.x, vPlace.z)).yx * vec2(-1.0, 1.0), sun.xz) + 0.001);
  vec3 colour = body * (0.55 + 0.75 * grain) * (0.75 + 0.5 * gully) * (1.0 + facing * 1.6);
  float line = 0.6 + 0.3 * (fbm(vec2(around / 260.0, 7.0)) - 0.5);
  float ridge = abs(gully - 0.5) + 0.45 * abs(grain - 0.5);
  float cover = snowy * smoothstep(line, line + 0.17, rise + 0.06 - ridge * 0.82);
  colour *= mix(vec3(0.48, 0.61, 0.82), vec3(1.32, 1.19, 1.03), smoothstep(-0.2, 0.2, facing));
  float wooded = step(0.01, snowy) * (1.0 - smoothstep(0.2, 0.5, rise + (grain - 0.5) * 0.35));
  colour = mix(colour, colour * vec3(0.42, 0.6, 0.5), wooded * 0.75);
  colour = mix(colour, snow * (0.46 + 0.64 * grain) * (1.0 + facing * 1.35), cover);
  colour = mix(colour, horizon, clamp(haze + (1.0 - haze) * (1.0 - smoothstep(-0.2, 0.45, rise)) * 0.5, 0.0, 1.0));
  gl_FragColor = vec4(colour, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function mountains(seed: number, radius: number, height: number, colour: number, haze: number, snowy = 0, white = 0xeef3f8): THREE.Mesh {
  const random = seeded(seed);
  const segments = 1024;
  const geometry = new THREE.CylinderGeometry(radius, radius, 1, segments, 1, true);
  const positions = geometry.getAttribute("position");
  const phases = Array.from({ length: 5 }, () => random() * Math.PI * 2);
  const jitter = Array.from({ length: segments }, () => random());
  const peaks = Array.from({ length: segments }, (_, i) => {
    const angle = (i / segments) * Math.PI * 2;
    const shape = [1, 2, 5, 12, 23].reduce((sum, frequency, k) => sum + Math.abs(Math.sin(angle * frequency * 2 + phases[k])) / (k + 1) ** 1.25, 0);
    return height * Math.max(0.12, 0.2 + 0.42 * shape + 0.034 * jitter[i]);
  });
  for (let i = 0; i < positions.count; i++) {
    const column = (i % (segments + 1)) % segments;
    positions.setY(i, positions.getY(i) > 0 ? peaks[column] : -700);
  }
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: {
      body: { value: new THREE.Color(colour).multiplyScalar(DAYLIGHT.sky * 0.34) },
      snow: { value: new THREE.Color(white).multiplyScalar(DAYLIGHT.sky * 0.62) },
      horizon: { value: DAYLIGHT.horizon },
      haze: { value: haze },
      height: { value: height },
      radius: { value: radius },
      snowy: { value: snowy },
      sun: { value: SUN },
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -1;
  return mesh;
}
