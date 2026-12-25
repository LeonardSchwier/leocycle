import * as THREE from "three";

export interface Air {
  sun: THREE.Vector3;
  glow: THREE.Color;
  falloff: number;
  edge: number;
}

const vec = (v: { x: number; y: number; z: number } | THREE.Color) => (v instanceof THREE.Color ? `vec3(${v.r.toFixed(4)}, ${v.g.toFixed(4)}, ${v.b.toFixed(4)})` : `vec3(${v.x.toFixed(4)}, ${v.y.toFixed(4)}, ${v.z.toFixed(4)})`);

export function aerialFog(air: Air) {
  return {
    pars_vertex: `
#ifdef USE_FOG
varying float vFogDepth;
#ifdef FOG_EXP2
varying vec3 vFogRay;
#endif
#endif`,
    vertex: `
#ifdef USE_FOG
vFogDepth = - mvPosition.z;
#ifdef FOG_EXP2
vFogRay = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;
#endif
#endif`,
    pars_fragment: `
#ifdef USE_FOG
uniform vec3 fogColor;
varying float vFogDepth;
#ifdef FOG_EXP2
uniform float fogDensity;
varying vec3 vFogRay;
#else
uniform float fogNear;
uniform float fogFar;
#endif
#endif`,
    fragment: `
#ifdef USE_FOG
#ifdef FOG_EXP2
float fogDistance = length(vFogRay);
vec3 fogDirection = vFogRay / max(fogDistance, 0.001);
float fogThin = exp(-clamp(vFogRay.y * 0.5 * ${air.falloff.toFixed(5)}, -1.5, 6.0));
float fogFactor = 1.0 - exp(-fogDensity * fogDistance * fogThin);
fogFactor = max(fogFactor, smoothstep(${(air.edge * 0.82).toFixed(1)}, ${air.edge.toFixed(1)}, fogDistance));
float fogToward = max(dot(fogDirection, ${vec(air.sun)}), 0.0);
vec3 fogHaze = fogColor * mix(vec3(1.0), vec3(0.45, 0.53, 0.62), smoothstep(0.01, 0.14, fogDirection.y)) + ${vec(air.glow)} * (pow(fogToward, 8.0) * 0.6 + pow(fogToward, 40.0) * 0.5);
gl_FragColor.rgb = mix(gl_FragColor.rgb, fogHaze, fogFactor);
#else
float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
#endif
#endif`,
  };
}

export function breathe(air: Air) {
  const chunks = aerialFog(air);
  THREE.ShaderChunk.fog_pars_vertex = chunks.pars_vertex;
  THREE.ShaderChunk.fog_vertex = chunks.vertex;
  THREE.ShaderChunk.fog_pars_fragment = chunks.pars_fragment;
  THREE.ShaderChunk.fog_fragment = chunks.fragment;
}
