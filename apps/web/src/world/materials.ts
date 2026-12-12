import * as THREE from "three";

export const wind = { value: 0 };

const WORLD = `
#include <project_vertex>
vec4 placed = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
placed = instanceMatrix * placed;
#endif
vWorld = (modelMatrix * placed).xyz;`;

const SURFACES = {
  ground: `
float macro = texture2D(detailSmooth, vWorld.xz / 211.0).r;
float middle = texture2D(detailSmooth, mat2(0.8, -0.6, 0.6, 0.8) * vWorld.xz / 31.0).r;
float fine = texture2D(detailGrain, vWorld.xz / 3.1).r;
diffuseColor.rgb *= mix(0.66, 1.2, macro) * mix(0.8, 1.14, middle) * mix(0.76, 1.12, fine);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.18, 1.05, 0.72), smoothstep(0.55, 0.85, middle) * 0.75);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.92, 0.82), smoothstep(0.6, 0.2, macro) * 0.5);
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
diffuseColor.rgb = mix(vec3(grey), diffuseColor.rgb, 0.85);`,
  road: `
float patches = texture2D(detailSmooth, vWorld.xz / 47.0).r;
float fine = texture2D(detailGrain, vWorld.xz / 1.3).r;
diffuseColor.rgb *= mix(0.84, 1.08, patches) * mix(0.8, 1.12, fine);`,
  wall: `
float fine = texture2D(detailGrain, vec2(vWorld.x + vWorld.z, vWorld.y) / 1.7).r;
float weather = texture2D(detailSmooth, vec2(vWorld.x - vWorld.z, vWorld.y * 3.0) / 19.0).r;
diffuseColor.rgb *= mix(0.9, 1.05, fine) * mix(0.88, 1.04, weather);`,
};

export function surface(kind: keyof typeof SURFACES, smooth: THREE.Texture, grain: THREE.Texture, options: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: kind === "road" ? 0.82 : 0.95, ...options });
  material.customProgramCacheKey = () => kind;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.detailSmooth = { value: smooth };
    shader.uniforms.detailGrain = { value: grain };
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWorld;").replace("#include <project_vertex>", WORLD);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWorld;\nuniform sampler2D detailSmooth;\nuniform sampler2D detailGrain;")
      .replace("#include <color_fragment>", `#include <color_fragment>\n${SURFACES[kind]}`);
  };
  return material;
}

export function swaying(reach: number, start: number): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  material.customProgramCacheKey = () => `sway:${reach}:${start}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float wind;").replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
#ifdef USE_INSTANCING
vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#else
vec3 root = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#endif
float bend = max(position.y - ${start.toFixed(2)}, 0.0) * ${reach.toFixed(3)};
float phase = wind * 1.3 + root.x * 0.11 + root.z * 0.07;
transformed.x += (sin(phase) + 0.45 * sin(wind * 3.7 + position.y * 2.3 + root.z)) * bend;
transformed.z += 0.7 * cos(phase * 0.83 + 1.7) * bend;`,
    );
  };
  return material;
}
