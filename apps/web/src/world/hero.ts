import * as THREE from "three";
import { frameLoop } from "../lib/scheduler";
import { Cyclist } from "./cyclist";
import { rendererName, softwareRenderer } from "./detail";
import { tree } from "./foliage";
import { loadPictures, surface, swaying, wind } from "./materials";
import { seeded } from "./path";
import { sky } from "./sky";
import { grain } from "./texture";

const SPEED = 9.5;
const CADENCE = 88;
const LANE = 1.5;
const BEHIND = 50;
const AHEAD = 230;
const SPAN = BEHIND + AHEAD;
const DASH = 9;
const POST = 25;
const SUN = new THREE.Vector3(-0.35, 0.09, 1).normalize();

function painted(geometry: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const colour = new THREE.Color(hex);
  const count = geometry.getAttribute("position").count;
  const values = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colour.toArray(values, i * 3);
  geometry.setAttribute("color", new THREE.BufferAttribute(values, 3));
  return geometry;
}

function ridge(seed: number, radius: number, height: number, hex: number): THREE.Mesh {
  const random = seeded(seed);
  const segments = 160;
  const geometry = new THREE.CylinderGeometry(radius, radius, 1, segments, 1, true);
  const positions = geometry.getAttribute("position");
  const peaks = Array.from({ length: segments }, (_, i) => height * (0.35 + 0.3 * Math.sin(i * 0.23 + seed) + 0.25 * Math.sin(i * 0.61 + seed * 2) + 0.25 * random()));
  for (let i = 0; i < positions.count; i++) {
    const column = (i % (segments + 1)) % segments;
    positions.setY(i, positions.getY(i) > 0 ? peaks[column] : -60);
  }
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: hex, side: THREE.BackSide, fog: false, depthWrite: false }));
  mesh.renderOrder = -1;
  return mesh;
}

function sunsetSky(): THREE.Mesh {
  const dome = sky();
  const { uniforms } = dome.material as THREE.ShaderMaterial;
  uniforms.horizon.value = new THREE.Color(0xffb27e);
  uniforms.zenith.value = new THREE.Color(0x34417c);
  uniforms.sun.value = SUN;
  return dome;
}

interface Planted {
  mesh: THREE.InstancedMesh;
  spots: { x: number; z: number; scale: number; turn: number }[];
}

export function startHero(container: HTMLElement, still: boolean): () => void {
  let renderer: THREE.WebGLRenderer;
  const slow = softwareRenderer(rendererName());
  try {
    renderer = new THREE.WebGLRenderer({ antialias: !slow, powerPreference: "low-power" });
  } catch {
    return () => undefined;
  }
  renderer.setPixelRatio(slow ? 1 : Math.min(window.devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = !slow;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  const releasePictures = loadPictures(Math.min(renderer.capabilities.getMaxAnisotropy(), 8));

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xf2b48c, 45, AHEAD);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 3000);
  const backdrop = new THREE.Group();
  backdrop.add(sunsetSky(), ridge(3, 1500, 150, 0x8b6f8c), ridge(7, 1100, 85, 0x6a5878), ridge(11, 800, 40, 0x4e4c63));
  scene.add(backdrop);

  const sun = new THREE.DirectionalLight(0xffb27a, 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(1024);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 140 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  const fill = new THREE.DirectionalLight(0xc9d4ff, 1.5);
  scene.add(new THREE.HemisphereLight(0xffd6b8, 0x40364d, 1.25), sun, sun.target, fill, fill.target);

  const fine = grain(5, 176, 0.6);
  const asphalt = grain(9, 172, 0.15);
  const smooth = grain(13, 0, 1);
  const ground = new THREE.Mesh(painted(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), 0x7d8a4c), surface("ground", smooth, fine, {}, !slow));
  const tarmac = painted(new THREE.PlaneGeometry(6.4, SPAN).rotateX(-Math.PI / 2).translate(0, 0.02, (AHEAD - BEHIND) / 2), 0x55575c);
  const across = tarmac.getAttribute("uv");
  for (let i = 0; i < across.count; i++) across.setXY(i, (across.getX(i) - 0.5) * 6.4, 0);
  const road = new THREE.Mesh(tarmac, surface("road", smooth, asphalt, { polygonOffset: true, polygonOffsetFactor: -1 }, !slow));
  ground.receiveShadow = road.receiveShadow = true;
  const white = new THREE.MeshLambertMaterial({ color: 0xeeeeea });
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
  const postMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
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
  const kinds: [THREE.BufferGeometry, number][] = [
    [tree("spruce", true), 70],
    [tree("oak", true), 34],
    [tree("bush", true), 50],
  ];
  const planted: Planted[] = kinds.map(([geometry, count]) => {
    const mesh = new THREE.InstancedMesh(geometry, foliage, count);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    const spots = Array.from({ length: count }, () => {
      const side = random() < 0.5 ? -1 : 1;
      return { x: side * (6.5 + random() ** 1.7 * 70), z: -BEHIND + random() * SPAN, scale: 0.7 + random() * 0.8, turn: random() * Math.PI * 2 };
    });
    for (let i = 0; i < count; i++) mesh.setColorAt(i, new THREE.Color().setScalar(0.8 + random() * 0.35));
    scene.add(mesh);
    return { mesh, spots };
  });

  const cyclist = new Cyclist();
  scene.add(cyclist.group);

  const dummy = new THREE.Object3D();
  const place = (travelled: number) => {
    for (const { mesh, spots } of planted) {
      spots.forEach((spot, i) => {
        const z = travelled - BEHIND + ((((spot.z + BEHIND - travelled) % SPAN) + SPAN) % SPAN);
        dummy.position.set(spot.x, 0, z);
        dummy.rotation.set(0, spot.turn, 0);
        dummy.scale.setScalar(spot.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  };

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = container;
    if (!width || !height) return;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.fov = width / height < 1 ? 50 : 36;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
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

    const angle = 1.35 + Math.sin(time * 0.11) * 1.05;
    const reach = 4.1 + Math.sin(time * 0.07) * 0.7;
    const rider = cyclist.group.position;
    camera.position.set(rider.x + Math.sin(angle) * reach, 1.15 + Math.sin(time * 0.17) * 0.35, rider.z - Math.cos(angle) * reach);
    camera.lookAt(rider.x, 0.95, rider.z + 0.5);
    if (camera.aspect > 1.2) {
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
      camera.lookAt(rider.x - right.x * 1.5, 1.05, rider.z + 0.5 - right.z * 1.5);
    }
    fill.position.copy(camera.position).add(new THREE.Vector3(0, 3, 0));
    fill.target.position.copy(rider);
    backdrop.position.copy(camera.position);
    sun.position.copy(rider).addScaledVector(SUN, 70);
    sun.target.position.copy(rider);
    renderer.render(scene, camera);
  };

  render(0);
  const stop = still ? () => undefined : frameLoop((seconds) => render(seconds));

  return () => {
    stop();
    observer.disconnect();
    cyclist.dispose();
    scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        (object.material as THREE.Material).dispose();
      }
    });
    [fine, asphalt, smooth].forEach((texture) => texture.dispose());
    releasePictures();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
}
