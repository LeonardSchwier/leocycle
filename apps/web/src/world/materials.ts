import * as THREE from "three";
import { leafAtlas } from "./leaves";
import { SUN } from "./sky";
import asphaltColour from "./assets/asphalt-colour.webp";
import asphaltSurface from "./assets/asphalt-surface.webp";
import grassColour from "./assets/grass-colour.webp";
import grassSurface from "./assets/grass-surface.webp";
import gravelColour from "./assets/gravel-colour.webp";
import gravelSurface from "./assets/gravel-surface.webp";
import rockColour from "./assets/rock-colour.webp";
import rockSurface from "./assets/rock-surface.webp";
import plasterColour from "./assets/plaster-colour.webp";
import plasterSurface from "./assets/plaster-surface.webp";
import brickColour from "./assets/brick-colour.webp";
import brickSurface from "./assets/brick-surface.webp";
import tilesColour from "./assets/tiles-colour.webp";
import tilesSurface from "./assets/tiles-surface.webp";

export const wind = { value: 0 };

const sunVector = () => `vec3(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)})`;

const PICTURES = {
  asphalt: { colour: asphaltColour, surface: asphaltSurface, mean: [0.1141, 0.1124, 0.1002] },
  grass: { colour: grassColour, surface: grassSurface, mean: [0.3198, 0.2357, 0.1061] },
  gravel: { colour: gravelColour, surface: gravelSurface, mean: [0.2988, 0.2235, 0.1512] },
  rock: { colour: rockColour, surface: rockSurface, mean: [0.2323, 0.1455, 0.0838] },
  plaster: { colour: plasterColour, surface: plasterSurface, mean: [0.4251, 0.4199, 0.4012] },
  brick: { colour: brickColour, surface: brickSurface, mean: [0.2767, 0.138, 0.0856] },
  tiles: { colour: tilesColour, surface: tilesSurface, mean: [0.3108, 0.0864, 0.0269] },
};

type Picture = keyof typeof PICTURES;

function flat(r: number, g: number, b: number, colour: boolean): THREE.DataTexture {
  const texture = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  if (colour) texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

const uniforms = Object.fromEntries(
  (Object.keys(PICTURES) as Picture[]).flatMap((name) => {
    const [r, g, b] = PICTURES[name].mean;
    const hex = new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace).getHex(THREE.SRGBColorSpace);
    return [
      [`${name}Colour`, { value: flat(hex >> 16, (hex >> 8) & 255, hex & 255, true) as THREE.Texture }],
      [`${name}Surface`, { value: flat(128, 128, 200, false) as THREE.Texture }],
      [`${name}Mean`, { value: new THREE.Vector3(r, g, b) }],
    ];
  }),
) as Record<string, { value: THREE.Texture | THREE.Vector3 }>;

const placeholders = Object.fromEntries(Object.entries(uniforms).map(([key, uniform]) => [key, uniform.value]));
let loaded: THREE.Texture[] = [];

export function loadPictures(anisotropy: number, fine: boolean, pictures = Object.keys(PICTURES) as Picture[]): () => void {
  if (loaded.length) return () => undefined;
  const loader = new THREE.TextureLoader();
  const textures = loaded;
  for (const name of pictures) {
    for (const part of ["colour", "surface"] as const) {
      // Low uses the neutral roughness texel and skips seven 1024² surface maps.
      if (!fine && part === "surface") continue;
      const texture = loader.load(PICTURES[name][part], () => {
        if (loaded !== textures) return;
        uniforms[`${name}${part === "colour" ? "Colour" : "Surface"}`].value = texture;
      });
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = anisotropy;
      texture.colorSpace = part === "colour" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      loaded.push(texture);
    }
  }
  return () => {
    if (loaded !== textures) return;
    for (const [key, uniform] of Object.entries(uniforms)) uniform.value = placeholders[key];
    textures.forEach((texture) => texture.dispose());
    loaded = [];
  };
}

const WORLD = `
#include <project_vertex>
vec4 placed = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
placed = instanceMatrix * placed;
#endif
vWorld = (modelMatrix * placed).xyz;
vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
vSoil = soil;
vRoad = uv;`;

const SAMPLERS = `
varying vec3 vWorld;
varying vec3 vWorldNormal;
varying vec4 vSoil;
varying vec2 vRoad;
uniform sampler2D detailSmooth;
uniform sampler2D detailGrain;
uniform float wind;
${(Object.keys(PICTURES) as Picture[]).map((name) => `uniform sampler2D ${name}Colour;\nuniform sampler2D ${name}Surface;\nuniform vec3 ${name}Mean;`).join("\n")}
vec3 tri(sampler2D map, vec3 p, vec3 w, float scale) {
  return texture2D(map, p.zy / scale).rgb * w.x + texture2D(map, p.xz / scale).rgb * w.y + texture2D(map, p.xy / scale).rgb * w.z;
}
vec3 triSlope(sampler2D map, vec3 p, vec3 w, float scale) {
  vec2 a = texture2D(map, p.zy / scale).rg * 2.0 - 1.0;
  vec2 b = texture2D(map, p.xz / scale).rg * 2.0 - 1.0;
  vec2 c = texture2D(map, p.xy / scale).rg * 2.0 - 1.0;
  return vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, b.y) * w.y + vec3(c.x, c.y, 0.0) * w.z;
}`;

const COLOUR = {
  ground: `
vec2 spot = vWorld.xz;
float macro = texture2D(detailSmooth, spot / 211.0).r;
float middle = texture2D(detailSmooth, mat2(0.8, -0.6, 0.6, 0.8) * spot / 31.0).r;
vec3 up = normalize(vWorldNormal);
float water = 1.0 - vSoil.w;
float rocky = clamp(vSoil.z + 1.0 - smoothstep(0.6, 0.84, up.y), 0.0, 1.0) * (1.0 - water);
float bare = clamp(vSoil.y, 0.0, 1.0) * (1.0 - rocky);
float green = max(1.0 - rocky - bare - water, 0.0);
vec3 weights = pow(abs(up), vec3(4.0));
weights /= weights.x + weights.y + weights.z;
vec2 nearUv = spot / 2.3;
vec2 farUv = mat2(0.6, 0.8, -0.8, 0.6) * spot / 8.9;
float blend = smoothstep(0.35, 0.65, middle);
vec3 grassTone = vec3(1.0);
vec3 gravelTone = vec3(1.0);
vec3 grassFeel = vec3(0.5, 0.5, 0.7);
vec3 gravelFeel = vec3(0.5, 0.5, 0.65);
if (green > 0.01) {
  grassTone = texture2D(grassColour, nearUv).rgb;
#ifdef FINE
  grassTone = mix(grassTone, texture2D(grassColour, farUv).rgb, blend);
#endif
  grassTone /= grassMean;
  grassFeel = texture2D(grassSurface, nearUv).rgb;
}
if (bare > 0.01) {
  gravelTone = texture2D(gravelColour, nearUv * 0.8).rgb;
#ifdef FINE
  gravelTone = mix(gravelTone, texture2D(gravelColour, farUv).rgb, blend);
#endif
  gravelTone /= gravelMean;
  gravelFeel = texture2D(gravelSurface, nearUv * 0.8).rgb;
}
vec3 rockTone = vec3(1.0);
if (rocky > 0.01) rockTone = tri(rockColour, vWorld, weights, 5.5) / rockMean;
vec3 tone = grassTone * green + gravelTone * bare + rockTone * rocky + vec3(1.0) * water;
float bright = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
vec3 natural = grassTone * grassMean * bright / dot(grassMean, vec3(0.2126, 0.7152, 0.0722));
diffuseColor.rgb *= mix(vec3(1.0), tone, 0.9);
diffuseColor.rgb = mix(diffuseColor.rgb, natural * 0.9, green * 0.45);
diffuseColor.rgb *= mix(0.72, 1.16, macro) * mix(0.86, 1.1, middle);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.14, 1.04, 0.74), smoothstep(0.55, 0.85, middle) * 0.6 * green);
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
diffuseColor.rgb = mix(vec3(grey), diffuseColor.rgb, 0.82);
diffuseColor.rgb *= 1.0 - water * 0.55;`,
  road: `
vec2 spot = vWorld.xz;
float patches = texture2D(detailSmooth, spot / 47.0).r;
float stains = texture2D(detailSmooth, mat2(0.8, -0.6, 0.6, 0.8) * spot / 9.0).r;
float across = abs(vRoad.x);
// Polished wheel paths wander slightly with the coarse asphalt patches.
vec2 lanes = (across + 0.22 * (patches - 0.5) - vec2(0.85, 2.35)) / 0.31;
float tracks = dot(exp(-lanes * lanes), vec2(1.0));
vec3 asphalt = texture2D(asphaltColour, spot / 3.1).rgb;
#ifdef FINE
asphalt = mix(asphalt, texture2D(asphaltColour, mat2(0.6, 0.8, -0.8, 0.6) * spot / 7.7).rgb, smoothstep(0.3, 0.7, patches));
#endif
asphalt /= asphaltMean;
vec3 feel = texture2D(asphaltSurface, spot / 3.1).rgb;
float paint = smoothstep(0.35, 0.6, dot(diffuseColor.rgb, vec3(0.33)));
diffuseColor.rgb *= mix(asphalt, mix(vec3(1.0), asphalt, 0.35), paint);
diffuseColor.rgb *= mix(0.84, 1.1, patches) * (1.0 - tracks * 0.23 * (1.0 - paint));
float damp = smoothstep(0.62, 0.8, stains) * smoothstep(0.4, 0.7, patches);
float grit = smoothstep(2.58, 3.32, across + 0.32 * (stains - 0.5));
float chip = smoothstep(0.88, 1.7, asphalt.r) * smoothstep(0.4, 0.7, stains);
diffuseColor.rgb *= 1.0 - damp * 0.25 - paint * chip * 0.48;
diffuseColor.rgb += vec3(0.065, 0.042, 0.021) * grit * (1.0 - paint) * asphalt;`,
  wall: `
vec3 facing = normalize(vWorldNormal);
vec2 level = facing.xz + vec2(0.0001, 0.0);
vec3 along = abs(facing.y) > 0.97 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(-level.y, 0.0, level.x));
vec3 rising = normalize(cross(along, facing));
vec2 face = vec2(dot(vWorld, along), dot(vWorld, rising));
float weather = texture2D(detailSmooth, vec2(face.x, face.y * 3.0) / 19.0).r;
float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
float top = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
float hue = clamp((top - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b))) / max(top, 0.01) * 1.2, 0.0, 0.7);
vec3 feel = vec3(0.5, 0.5, 0.9);
if (vSoil.y > 0.5 && vSoil.z > 0.5) {
  vec3 picture = texture2D(rockColour, face / 1.6).rgb;
  diffuseColor.rgb *= mix(vec3(1.0), picture / rockMean, 0.8);
  feel = texture2D(rockSurface, face / 1.6).rgb;
} else if (vSoil.x > 0.5) {
  vec3 picture = texture2D(plasterColour, face / 1.8).rgb;
  diffuseColor.rgb *= mix(vec3(1.0), picture / plasterMean, 0.85);
  feel = texture2D(plasterSurface, face / 1.8).rgb;
} else if (vSoil.y > 0.5) {
  vec3 picture = texture2D(brickColour, face / 1.4).rgb;
  float shade = dot(picture, vec3(0.2126, 0.7152, 0.0722)) / dot(brickMean, vec3(0.2126, 0.7152, 0.0722));
  diffuseColor.rgb = mix(diffuseColor.rgb * shade, picture * lum / dot(brickMean, vec3(0.2126, 0.7152, 0.0722)), hue);
  feel = texture2D(brickSurface, face / 1.4).rgb;
} else if (vSoil.z > 0.5) {
  vec3 picture = texture2D(tilesColour, face / 2.5).rgb;
  float shade = dot(picture, vec3(0.2126, 0.7152, 0.0722)) / dot(tilesMean, vec3(0.2126, 0.7152, 0.0722));
  diffuseColor.rgb = mix(diffuseColor.rgb * shade, picture * lum / dot(tilesMean, vec3(0.2126, 0.7152, 0.0722)), hue);
  feel = texture2D(tilesSurface, face / 2.5).rgb;
  float moss = smoothstep(0.55, 0.85, texture2D(detailSmooth, face / 7.0).r);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.9, 0.62), moss * 0.55);
} else if (vSoil.w < 0.5) {
  float fine = texture2D(detailGrain, face / 1.7).r;
  diffuseColor.rgb *= mix(0.9, 1.05, fine);
}
diffuseColor.rgb *= mix(0.88, 1.04, weather);
if (vSoil.x + vSoil.y > 0.5 && vRoad.x < 40.0) {
  float streak = texture2D(detailSmooth, vec2(face.x * 2.3, face.y * 0.08)).r;
  float splash = 1.0 - smoothstep(0.0, 0.9 + streak * 0.9, vRoad.x);
  float eave = 1.0 - smoothstep(0.0, 0.7, vRoad.y);
  float runs = smoothstep(0.5, 0.8, streak) * (1.0 - smoothstep(0.2, 3.0 + streak * 3.0, vRoad.y));
  float faded = smoothstep(0.45, 0.75, texture2D(detailSmooth, face / 6.0).r);
  diffuseColor.rgb *= (1.0 - splash * 0.38) * (1.0 - eave * 0.32) * (1.0 - runs * 0.28);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.08, 1.06, 1.02) + 0.03, faded * 0.5);
}`,
};

const SHAPE = {
  ground: `
#ifdef FINE
{
  vec3 n = normalize(vWorldNormal);
  vec3 t = normalize(vec3(1.0, 0.0, 0.0) - n * n.x);
  vec3 b = normalize(vec3(0.0, 0.0, 1.0) - n * n.z);
  vec2 grassSlope = grassFeel.rg * 2.0 - 1.0;
  vec2 gravelSlope = gravelFeel.rg * 2.0 - 1.0;
  vec3 push = (t * grassSlope.x + b * grassSlope.y) * green * 0.9 + (t * gravelSlope.x + b * gravelSlope.y) * bare * 1.1;
  if (rocky > 0.01) push += triSlope(rockSurface, vWorld, weights, 5.5) * rocky * 1.3;
  if (water > 0.01) {
    vec2 waves = texture2D(gravelSurface, spot / 17.0 + vec2(wind * 0.011, wind * 0.007)).rg + texture2D(gravelSurface, mat2(0.6, 0.8, -0.8, 0.6) * spot / 29.0 - vec2(wind * 0.006, wind * 0.012)).rg - 1.0;
    push += (t * waves.x + b * waves.y) * water * 0.12;
  }
  float away = smoothstep(20.0, 140.0, distance(vWorld, cameraPosition)) * (1.0 - water);
  if (away > 0.01) {
    vec2 broad = texture2D(rockSurface, mat2(0.8, 0.6, -0.6, 0.8) * spot / 150.0).rg * 2.0 - 1.0;
    vec2 narrow = texture2D(rockSurface, spot / 43.0).rg * 2.0 - 1.0;
    float rugged = mix(1.0, 2.6, smoothstep(0.97, 0.75, n.y));
    push += (t * (broad.x + narrow.x * 0.5) + b * (broad.y + narrow.y * 0.5)) * away * rugged;
  }
  normal = normalize((viewMatrix * vec4(normalize(n + push), 0.0)).xyz) * faceDirection;
}
#endif`,
  road: `
#ifdef FINE
{
  vec3 n = normalize(vWorldNormal);
  vec3 t = normalize(vec3(1.0, 0.0, 0.0) - n * n.x);
  vec3 b = normalize(vec3(0.0, 0.0, 1.0) - n * n.z);
  vec2 slope = feel.rg * 2.0 - 1.0;
  normal = normalize((viewMatrix * vec4(normalize(n + (t * slope.x + b * slope.y) * (1.0 - paint * 0.6) * (1.0 - damp * 0.7)), 0.0)).xyz) * faceDirection;
}
#endif`,
  wall: `
#ifdef FINE
if (vSoil.x + vSoil.y + vSoil.z > 0.5) {
  vec2 slope = feel.rg * 2.0 - 1.0;
  normal = normalize((viewMatrix * vec4(normalize(facing + (along * slope.x + rising * slope.y) * 1.1), 0.0)).xyz) * faceDirection;
}
#endif`,
};

const ROUGH = {
  ground: `
roughnessFactor = clamp(0.25 + (grassFeel.b * green + gravelFeel.b * bare) * 0.9 + rocky * 0.75, 0.3, 1.0);
roughnessFactor = mix(roughnessFactor, 0.06, water);`,
  road: `
roughnessFactor = clamp(0.5 + feel.b * 0.5 - tracks * 0.23 * (1.0 - paint), 0.45, 1.0);
roughnessFactor = mix(roughnessFactor, 0.28, damp);
roughnessFactor = mix(roughnessFactor, 0.55, paint);`,
  wall: `
roughnessFactor = vSoil.x + vSoil.y + vSoil.z > 0.5 ? clamp(0.35 + feel.b * 0.7, 0.5, 1.0) : roughnessFactor;
roughnessFactor = vSoil.w > 0.5 ? 0.08 : roughnessFactor;`,
};

export function surface(kind: keyof typeof COLOUR, smooth: THREE.Texture, grain: THREE.Texture, options: THREE.MeshStandardMaterialParameters, fine = true): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: kind === "wall" ? 0.9 : 1, ...options });
  if (fine) material.defines = { FINE: "" };
  material.customProgramCacheKey = () => `${kind}:${fine}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { detailSmooth: { value: smooth }, detailGrain: { value: grain }, wind });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 soil;\nvarying vec3 vWorld;\nvarying vec3 vWorldNormal;\nvarying vec4 vSoil;\nvarying vec2 vRoad;")
      .replace("#include <project_vertex>", WORLD);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${SAMPLERS}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${COLOUR[kind]}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${ROUGH[kind]}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${SHAPE[kind]}`);
  };
  return material;
}

export function swaying(reach: number, start: number, leafy: boolean | THREE.Texture = false, fade = 0): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  if (leafy) Object.assign(material, { map: leafy === true ? leafAtlas() : leafy, alphaTest: 0.45, alphaToCoverage: true, side: THREE.DoubleSide });
  if (fade) material.defines = { FADE: fade.toFixed(1) };
  material.customProgramCacheKey = () => `sway:${reach}:${start}:${leafy === true || !leafy ? leafy : leafy.uuid}:${fade}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wind = wind;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      `#include <normal_fragment_begin>
#ifdef DOUBLE_SIDED
normal *= faceDirection;
#endif
#ifdef USE_MAP
float backlit = pow(max(dot(normalize(-vViewPosition), normalize((viewMatrix * vec4(${sunVector()}, 0.0)).xyz)), 0.0), 3.0);
#endif`,
    ).replace(
      "#include <lights_fragment_end>",
      `#include <lights_fragment_end>
#ifdef USE_MAP
// Transmitted sunlight warms thin leaves while shaded crowns retain sky fill.
float leaf = smoothstep(0.0, 0.04, diffuseColor.g - diffuseColor.r);
reflectedLight.indirectDiffuse += diffuseColor.rgb * (vec3(0.17, 0.23, 0.29) + backlit * vec3(1.45, 1.05, 0.45) * leaf);
#endif`,
    );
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
transformed.z += 0.7 * cos(phase * 0.83 + 1.7) * bend;
#ifdef FADE
transformed *= smoothstep(FADE, FADE * 0.6, distance(root, cameraPosition));
#endif`,
    );
  };
  return material;
}
