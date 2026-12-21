import * as THREE from "three";
import { frameLoop } from "../lib/scheduler";
import { breathe } from "./atmosphere";
import { mountains } from "./backdrop";
import { Cyclist } from "./cyclist";
import { limitedHardware, release, rendererName, softwareRenderer } from "./detail";
import { leafTint, meadowClump, tree } from "./foliage";
import { meadowCard } from "./leaves";
import { loadPictures, surface, swaying, wind } from "./materials";
import { seeded } from "./path";
import { DAYLIGHT, photoSky, skyPicture, SUN, SUN_COLOUR, surroundings } from "./sky";
import { grain } from "./texture";

const SPEED = 9.5;
const CADENCE = 88;
// Film from across the centre line so the camera stays inside both verges.
const LANE = -1.5;
const BEHIND = 50;
const AHEAD = 230;
const SPAN = BEHIND + AHEAD;
const DASH = 9;
const POST = 25;
const SIGHT = 420;
const GROUND = 0x6c7254;

function painted(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const colour = new THREE.Color(hex);
  const count = geometry.getAttribute("position").count;
  const values = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colour.toArray(values, i * 3);
  geometry.setAttribute("color", new THREE.BufferAttribute(values, 3));
  return geometry;
}

export function startHero(container: HTMLElement, still: boolean): () => void {
  let renderer: THREE.WebGLRenderer;
  const slow = limitedHardware(rendererName());
  try {
    renderer = new THREE.WebGLRenderer({ antialias: !slow, powerPreference: "low-power" });
  } catch {
    return () => undefined;
  }
  renderer.setPixelRatio(slow ? 1 : Math.min(window.devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = DAYLIGHT.exposure;
  renderer.shadowMap.enabled = !slow;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);
  const releasePictures = loadPictures(Math.min(renderer.capabilities.getMaxAnisotropy(), slow ? 4 : 8), !slow, ["asphalt", "grass"]);

  const scene = new THREE.Scene();
  breathe({ sun: SUN, glow: SUN_COLOUR.clone().multiplyScalar(DAYLIGHT.sky * 0.5), falloff: 0.004, edge: SIGHT });
  scene.fog = new THREE.FogExp2(DAYLIGHT.horizon, 1.1 / SIGHT);
  let reflections = surroundings(renderer, null, GROUND);
  scene.environment = reflections.texture;
  scene.environmentIntensity = DAYLIGHT.ambient;
  let stopped = false;
  const picture = skyPicture((loaded) => {
    if (stopped) return;
    reflections.dispose();
    reflections = surroundings(renderer, loaded, GROUND);
    scene.environment = reflections.texture;
    if (still) render(0);
  });
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 3000);
  const backdrop = new THREE.Group();
  backdrop.add(photoSky(picture), mountains(4, 1900, 440, 0x657589, 0.25, 1), mountains(5, 1500, 185, 0x355453, 0.38));
  scene.add(backdrop);

  const sun = new THREE.DirectionalLight(SUN_COLOUR, DAYLIGHT.sun);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(1024);
  sun.shadow.radius = 2;
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 140 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const fine = grain(5, 176, 0.6);
  const asphalt = grain(9, 172, 0.15);
  const smooth = grain(13, 0, 1);
  const ground = new THREE.Mesh(painted(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), 0x7d8a4c), surface("ground", smooth, fine, {}, !slow));
  const tarmac = painted(new THREE.PlaneGeometry(6.4, SPAN).rotateX(-Math.PI / 2).translate(0, 0.02, (AHEAD - BEHIND) / 2), 0x55575c);
  const across = tarmac.getAttribute("uv");
  for (let i = 0; i < across.count; i++) across.setXY(i, (across.getX(i) - 0.5) * 6.4, 0);
  const road = new THREE.Mesh(tarmac, surface("road", smooth, asphalt, { polygonOffset: true, polygonOffsetFactor: -1 }, !slow));
  ground.receiveShadow = road.receiveShadow = true;
  const white = new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.6 });
  const edges = new THREE.Group();
  for (const x of [-2.95, 2.95]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.12, SPAN).rotateX(-Math.PI / 2).translate(x, 0.035, (AHEAD - BEHIND) / 2), white);
    line.receiveShadow = true;
    edges.add(line);
  }
  const dashes = new THREE.Group();
  for (let z = -BEHIND; z < AHEAD; z += DASH) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 3).rotateX(-Math.PI / 2).translate(0, 0.035, z), white);
    dash.receiveShadow = true;
    dashes.add(dash);
  }
  const posts = new THREE.Group();
  const post = painted(new THREE.BoxGeometry(0.12, 0.95, 0.12).translate(0, 0.47, 0), 0xf2f2ee);
  const band = painted(new THREE.BoxGeometry(0.13, 0.16, 0.13).translate(0, 0.75, 0), 0x202227);
  const postMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
  for (let z = -BEHIND; z < AHEAD; z += POST) {
    for (const x of [-4.1, 4.1]) {
      const group = new THREE.Group();
      group.add(new THREE.Mesh(post, postMaterial), new THREE.Mesh(band, postMaterial));
      group.position.set(x, 0, z + (x > 0 ? POST / 2 : 0));
      group.children.forEach((child) => (child.castShadow = true));
      posts.add(group);
    }
  }
  scene.add(ground, road, edges, dashes, posts);

  const random = seeded(29);
  const foliage = swaying(0.022, 1, true);
  const grass = swaying(0.25, 0, meadowCard(), 45);
  const kinds: [THREE.BufferGeometry, number, number, number, THREE.Material][] = [
    [tree("spruce", !slow), 44, 12, 73, foliage],
    [tree("pine", !slow), 24, 12, 73, foliage],
    [tree("bush", !slow), 86, 5, 16, foliage],
    [meadowClump(), slow ? 350 : 1200, 3.3, 4, grass],
  ];
  const dummy = new THREE.Object3D();
  const planted = kinds.map(([geometry, count, offset, spread, material]) => {
    const verge = material === grass;
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.castShadow = !verge;
    mesh.frustumCulled = false;
    for (let i = 0; i < count; i++) {
      const side = random() < 0.5 ? -1 : 1;
      dummy.position.set(side * (offset + random() * spread), 0, -BEHIND + random() * SPAN);
      dummy.scale.setScalar(0.7 + random() * 0.8);
      dummy.rotation.set(0, random() * Math.PI * 2, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    const tint = new THREE.Color(verge ? 0x829342 : 0xffffff);
    for (let i = 0; i < count; i++) mesh.setColorAt(i, leafTint(0.76 + random() * 0.52, random() * 2 - 1).multiply(tint));
    scene.add(mesh);
    return mesh;
  });

  const cyclist = new Cyclist(slow);
  scene.add(cyclist.group);

  // Recycle only plants that pass behind the camera. Matrix element 14 is Z.
  const place = (travelled: number) => {
    for (const mesh of planted) {
      const matrices = mesh.instanceMatrix;
      for (let i = 0; i < mesh.count; i++) {
        const z = i * 16 + 14;
        if (matrices.array[z] >= travelled - BEHIND) continue;
        matrices.array[z] += SPAN;
        matrices.addUpdateRange(z, 1);
        matrices.needsUpdate = true;
      }
    }
  };

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.fov = width < 900 ? 52 : 34;
    // Keep the rider clear of the title throughout the tracking shot.
    camera.setViewOffset(width, height, width >= 900 ? -width * 0.21 : 0, width < 900 ? -height * 0.15 : 0, width, height);
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(() => {
    resize();
    if (still) render(0);
  });
  observer.observe(container);
  resize();

  let travelled = 0;
  let time = 9;
  const render = (seconds: number) => {
    time += seconds;
    travelled += SPEED * seconds;
    wind.value += seconds;
    cyclist.group.position.set(LANE, 0, travelled);
    cyclist.animate(seconds, SPEED, CADENCE);
    ground.position.set(0, 0, travelled);
    road.position.z = edges.position.z = travelled;
    dashes.position.z = Math.floor(travelled / DASH) * DASH;
    posts.position.z = Math.floor(travelled / POST) * POST;
    place(travelled);

    const angle = 0.78 + Math.sin(time * 0.15) * 0.46;
    const reach = 3.72 + Math.sin(time * 0.12) * 0.24;
    const rider = cyclist.group.position;
    camera.position.set(rider.x + Math.sin(angle) * reach, 0.84 + Math.sin(time * 0.17) * 0.16, rider.z - Math.cos(angle) * reach);
    camera.lookAt(rider.x, 0.87, rider.z + 0.08);
    backdrop.position.copy(camera.position);
    sun.position.copy(rider).addScaledVector(SUN, 70);
    sun.target.position.copy(rider);
    renderer.render(scene, camera);
  };

  render(0);
  let elapsed = 0;
  const stop = still ? () => undefined : frameLoop((seconds) => {
    elapsed += seconds;
    if (slow && elapsed < 1 / 24) return;
    render(elapsed);
    elapsed = 0;
  });

  return () => {
    stop();
    stopped = true;
    observer.disconnect();
    planted.forEach((mesh) => mesh.dispose());
    cyclist.dispose();
    scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        (object.material as THREE.Material).dispose();
      }
    });
    [fine, asphalt, smooth].forEach((texture) => texture.dispose());
    releasePictures();
    picture.dispose();
    reflections.dispose();
    release(renderer, softwareRenderer(rendererName()));
  };
}
