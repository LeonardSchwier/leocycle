import * as THREE from "three";
import type { Camera, Profile, RouteDetail, Scenery } from "../api/types";
import { Cyclist } from "./cyclist";
import { seated, settle } from "./posture";
import { type HardwareHints, canvasRatio, dropFinish, limitedHardware, nextDetail, release, rendererName, softwareRenderer } from "./detail";
import { RoadPath } from "./path";
import { level, RealScenery } from "./real";
import { loadPictures, wind } from "./materials";
import { breathe } from "./atmosphere";
import { Finish } from "./post";
import { mountains } from "./backdrop";
import { DAYLIGHT, photoSky, skyPicture, SUN, SUN_COLOUR, surroundings } from "./sky";
import { themeFor } from "./themes";
import { ChunkStreamer, SceneryKit } from "./scenery";

export interface Motion {
  position: number;
  speed: number;
  cadence: number;
  age: number;
  moving: boolean;
  grade?: number;
  power?: number;
}

export const QUALITY = {
  low: { ratio: 0.75, sample: 0, pixels: 0, shadow: 0, density: 0.35, ahead: 500, fps: 30, post: false, light: false },
  balanced: { ratio: 1, sample: 1, pixels: 4.2e6, shadow: 1024, density: 0.7, ahead: 750, fps: 30, post: false, light: false },
  high: { ratio: 1, sample: 2, pixels: 12.5e6, shadow: 4096, density: 1.1, ahead: 1250, fps: 50, post: true, light: true },
  auto: { ratio: 1, sample: 1.5, pixels: 8.3e6, shadow: 4096, density: 0.85, ahead: 900, fps: 30, post: false, light: true },
};

export function rideQuality(requested: Profile["graphics_quality"], renderer: string, hints?: HardwareHints) {
  if (softwareRenderer(renderer)) return "low";
  return requested === "auto" && limitedHardware(renderer, hints) ? "low" : requested;
}

export function sharpest(quality: { ratio: number; sample: number; pixels: number }, device: number, area: number): number {
  const native = Math.min(device, quality.ratio);
  if (!quality.sample || area <= 0) return native;
  return Math.max(native, Math.min(device * quality.sample, Math.sqrt(quality.pixels / area)));
}

const MAX_LOOK_ASIDE = 0.35;

export const SHADOW = { half: 30, ahead: 20 };

export function shadowCentre(here: THREE.Vector3, forward: THREE.Vector3, size: number, sun = SUN): THREE.Vector3 {
  const centre = here.clone().addScaledVector(forward, SHADOW.ahead);
  if (!size) return centre;
  const right = new THREE.Vector3(0, 1, 0).cross(sun).normalize();
  const up = sun.clone().cross(right).normalize();
  const texel = (SHADOW.half * 2) / size;
  const [x, y] = [centre.dot(right), centre.dot(up)];
  return centre.addScaledVector(right, Math.round(x / texel) * texel - x).addScaledVector(up, Math.round(y / texel) * texel - y);
}

export function keepInView(eye: THREE.Vector3, focus: THREE.Vector3, rider: THREE.Vector3): THREE.Vector3 {
  const heading = (p: THREE.Vector3) => Math.atan2(p.x - eye.x, p.z - eye.z);
  const aside = Math.atan2(Math.sin(heading(focus) - heading(rider)), Math.cos(heading(focus) - heading(rider)));
  const excess = aside - Math.min(Math.max(aside, -MAX_LOOK_ASIDE), MAX_LOOK_ASIDE);
  return focus.clone().sub(eye).applyAxisAngle(new THREE.Vector3(0, 1, 0), -excess).add(eye);
}

export function lean(current: number, here: THREE.Vector3, ahead: THREE.Vector3, last: { at: THREE.Vector3; heading: number } | null, seconds: number): number {
  if (!last || seconds <= 0) return current;
  const heading = Math.atan2(ahead.x, ahead.z);
  const turn = Math.atan2(Math.sin(heading - last.heading), Math.cos(heading - last.heading));
  const speed = Math.min(here.distanceTo(last.at) / seconds, 25);
  const wanted = Math.min(Math.max(Math.atan((speed * turn) / seconds / 9.81), -0.45), 0.45);
  return current + (wanted - current) * Math.min(seconds * 6, 1);
}

function startArch(path: RoadPath): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: 0xf66f2c, roughness: 0.6 });
  for (const x of [-4, 4]) {
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.35, 5, 0.35), material);
    pole.position.set(x, 2.5, 0);
    group.add(pole);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.9, 0.35), material);
  beam.position.y = 5;
  group.add(beam);
  path.point(12, group.position);
  const ahead = path.tangent(12);
  group.rotation.y = Math.atan2(ahead.x, ahead.z);
  return group;
}

export class World {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(62, 1, 0.08, 4000);
  private path: RoadPath;
  private kit: SceneryKit;
  private releasePictures: () => void;
  private finish: Finish;
  private chunks: ChunkStreamer | null = null;
  private real: RealScenery | null = null;
  private lane: number;
  private sea: THREE.Mesh | null = null;
  private sun = new THREE.DirectionalLight(SUN_COLOUR, DAYLIGHT.sun);
  private backdrop = new THREE.Group();
  private floor: THREE.Mesh;
  private reflections: THREE.WebGLRenderTarget | null = null;
  private picture: THREE.Texture;
  private observer: ResizeObserver;
  private quality: (typeof QUALITY)[keyof typeof QUALITY];
  private view: Camera;
  private distance: number;
  private placed = false;
  private posture = seated();
  private lean = 0;
  private behind = new THREE.Vector3(0, 0, 1);
  private last: { at: THREE.Vector3; heading: number } | null = null;
  private ratio: number;
  private step = 0;
  private frames = 0;
  private measured = 0;
  private settled = false;
  private software = softwareRenderer(rendererName());
  private cyclist = new Cyclist(this.software);
  private shade: THREE.Mesh;

  constructor(
    private container: HTMLElement,
    route: RouteDetail,
    options: { quality: Profile["graphics_quality"]; camera: Camera; position: number; scenery: Scenery | null; onContext: (lost: boolean) => void },
  ) {
    const quality = rideQuality(options.quality, rendererName());
    this.quality = QUALITY[quality];
    container.dataset.quality = quality;
    this.kit = new SceneryKit(quality !== "low");
    this.view = options.camera;
    this.distance = options.position;
    this.path = new RoadPath(route);
    this.lane = route.lane ?? 1.4;
    this.renderer = new THREE.WebGLRenderer({ antialias: quality !== "low", alpha: false, powerPreference: "high-performance" });
    this.ratio = sharpest(this.quality, window.devicePixelRatio, container.clientWidth * container.clientHeight || window.innerWidth * window.innerHeight);
    this.renderer.shadowMap.enabled = this.quality.shadow > 0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = DAYLIGHT.exposure;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.finish = new Finish(this.renderer, this.scene, this.camera, { light: this.quality.light, bloom: this.quality.post });
    this.renderer.setPixelRatio(canvasRatio(this.finish.active, this.ratio, window.devicePixelRatio));
    const canvas = this.renderer.domElement;
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      options.onContext(true);
    });
    canvas.addEventListener("webglcontextrestored", () => options.onContext(false));
    container.appendChild(canvas);
    this.releasePictures = loadPictures(Math.min(this.renderer.capabilities.getMaxAnisotropy(), quality === "low" ? 4 : 16), quality !== "low");

    const sight = options.scenery ? this.quality.ahead * 2.2 : this.quality.ahead;
    breathe({ sun: SUN, glow: SUN_COLOUR.clone().multiplyScalar(DAYLIGHT.sky * 0.5), falloff: 0.004, edge: sight });
    this.scene.fog = new THREE.FogExp2(DAYLIGHT.horizon, 1.1 / sight);
    this.scene.add(this.sun, this.sun.target);
    const ground = new THREE.Color(0x5f6b45);
    const light = (picture: THREE.Texture | null) => {
      this.reflections?.dispose();
      this.reflections = surroundings(this.renderer, picture, ground.getHex());
      this.scene.environment = this.reflections.texture;
    };
    if (!this.software) light(null);
    this.picture = skyPicture(light, () => {
      if (!this.scene.environment) light(null);
    });
    this.scene.environmentIntensity = DAYLIGHT.ambient;
    if (this.quality.shadow) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.setScalar(this.quality.shadow);
      Object.assign(this.sun.shadow.camera, { left: -SHADOW.half, right: SHADOW.half, top: SHADOW.half, bottom: -SHADOW.half, near: 1, far: 260 });
      this.sun.shadow.bias = -0.0005;
      this.sun.shadow.normalBias = 0.05;
      this.sun.shadow.radius = this.quality.shadow >= 4096 ? 1 : 2;
    }
    this.backdrop.add(photoSky(this.picture));
    if (!options.scenery) this.backdrop.add(mountains(route.seed + 1, 1900, 330, 0x7d8a96, 0.5, 1), mountains(route.seed + 2, 1500, 140, 0x5d6a58, 0.3));
    else {
      const { peaks, treeline } = themeFor(options.scenery.theme);
      if (peaks) this.backdrop.add(mountains(route.seed + 1, 1900, 260 * peaks.height, peaks.rock, 0.34, 1, peaks.snow), mountains(route.seed + 2, 1750, 150 * peaks.height, peaks.rock, 0.24, 0.4));
      if (treeline !== null) this.backdrop.add(mountains(route.seed + 3, 1500, 24, treeline, 0.45));
    }
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(1400, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5f8a42, roughness: 1 }));
    this.shade = new THREE.Mesh(this.kit.patch, this.kit.shade);
    this.shade.scale.set(0.42, 1, 1.1);
    this.shade.renderOrder = 1;
    this.scene.add(this.backdrop, startArch(this.path), this.cyclist.group, this.shade);
    const detail = { ahead: this.quality.ahead, density: this.quality.density, shadows: this.quality.shadow > 0 };
    if (options.scenery) {
      this.real = new RealScenery(this.scene, { ...options.scenery, road: level(options.scenery.road, route) }, this.kit, detail);
      this.real.update(this.path.point(this.distance), Number.POSITIVE_INFINITY);
      if (options.scenery.sea) {
        this.sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0f3a52, roughness: 0.12 }));
        this.sea.position.y = -0.6;
        this.scene.add(this.sea);
      }
    } else {
      this.scene.add(this.floor);
      this.chunks = new ChunkStreamer(this.scene, this.path, this.kit, detail);
      this.chunks.update(this.path.clamp(this.distance), 100);
    }
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    this.setCamera(options.camera);
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height) return;
    const ceiling = sharpest(this.quality, window.devicePixelRatio, width * height);
    if (this.ratio > ceiling) this.ratio = ceiling;
    this.renderer.setPixelRatio(canvasRatio(this.finish.active, this.ratio, window.devicePixelRatio));
    this.renderer.setSize(width, height);
    this.finish.resize(width, height, this.ratio);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  setCamera(view: Camera) {
    this.view = view;
    this.placed = false;
    this.cyclist.setFirstPerson(view === "first");
    this.camera.fov = view === "first" ? 72 : 58;
    this.camera.updateProjectionMatrix();
  }

  private adapt(seconds: number) {
    this.frames++;
    this.measured += seconds;
    if (this.measured < 2) return;
    const fps = this.frames / this.measured;
    this.frames = this.measured = 0;
    this.container.dataset.fps = fps.toFixed(0);
    this.container.dataset.chunks = String((this.real ?? this.chunks)?.size);
    this.container.dataset.detail = String(this.step);
    this.container.dataset.triangles = String(this.renderer.info.render.triangles);
    this.container.dataset.calls = String(this.renderer.info.render.calls);
    this.container.dataset.post = String(this.finish.active);
    if (!this.settled) {
      this.settled = true;
      return;
    }
    if (dropFinish(fps, this.quality.fps, this.finish.active)) {
      this.finish.stop();
      this.resize();
      return;
    }
    const ceiling = sharpest(this.quality, window.devicePixelRatio, this.container.clientWidth * this.container.clientHeight);
    const next = nextDetail(fps, this.quality.fps, ceiling, { ratio: this.ratio, step: this.step });
    if (next.step > this.step) this.simplify(next.step);
    if (next.ratio === this.ratio) return;
    this.ratio = next.ratio;
    this.resize();
  }

  private simplify(step: number) {
    this.step = step;
    if (step === 1) this.sun.castShadow = false;
    else (this.real ?? this.chunks)?.reduce();
  }

  frame(seconds: number, elapsed: number, motion: Motion) {
    const speed = motion.moving ? motion.speed : 0;
    wind.value += seconds;
    const target = motion.position + speed * Math.min(motion.age, 0.6);
    this.distance += speed * seconds;
    const error = this.path.delta(this.distance, target);
    this.distance = this.path.clamp(Math.abs(error) > 60 ? target : this.distance + error * Math.min(seconds * 2.5, 1));
    this.chunks?.update(this.distance);

    const ahead = new THREE.Vector3();
    const here = this.path.pose(this.distance, this.lane, new THREE.Vector3(), ahead);
    this.real?.update(here);
    this.sea?.position.set(here.x, -0.6, here.z);
    this.lean = lean(this.lean, here, ahead, this.last, seconds);
    this.last = { at: here.clone(), heading: Math.atan2(ahead.x, ahead.z) };
    this.cyclist.group.position.copy(here);
    this.cyclist.group.position.y += this.real ? 0.05 : 0.02;
    this.cyclist.group.lookAt(here.clone().add(ahead));
    this.cyclist.group.rotateZ(-this.lean);
    this.shade.visible = !this.sun.castShadow;
    this.shade.position.copy(here).addScaledVector(SUN, -0.32).setY(here.y + (this.real ? 0.11 : 0.07));
    this.shade.lookAt(this.shade.position.clone().add(ahead));
    this.posture = settle(this.posture, { speed, grade: motion.grade ?? 0, power: motion.moving ? (motion.power ?? 0) : 0 }, seconds);
    this.cyclist.animate(seconds, speed, motion.moving ? motion.cadence : 0, this.posture.now);
    this.cyclist.group.updateMatrixWorld(true);

    const flat = ahead.clone().setY(0).normalize();
    if (!this.placed) this.behind.copy(flat);
    else this.behind.lerp(flat, 1 - Math.exp(-seconds * 3)).normalize();
    if (this.view === "first") {
      this.camera.position.copy(this.cyclist.group.localToWorld(new THREE.Vector3(0, 1.5, -0.24)));
      const focus = this.path.pose(this.distance + 7, this.lane);
      focus.y += 0.1;
      this.camera.lookAt(focus);
    } else {
      const wanted = here.clone().addScaledVector(this.behind, -3.1).add(new THREE.Vector3(-this.behind.z, 0, this.behind.x).multiplyScalar(0.85));
      wanted.y = Math.max(wanted.y, here.y) + 1.95;
      if (!this.placed || this.camera.position.distanceTo(wanted) > 30) this.camera.position.copy(wanted);
      else this.camera.position.lerp(wanted, 1 - Math.exp(-seconds * 5));
      const focus = this.path.pose(this.distance + 6, this.lane - 0.2);
      focus.y += 0.7;
      this.camera.lookAt(keepInView(this.camera.position, focus, here));
    }
    this.placed = true;
    this.backdrop.position.set(this.camera.position.x, this.camera.position.y, this.camera.position.z);
    this.floor.position.set(here.x, here.y - 45, here.z);
    const lit = shadowCentre(here, this.behind, this.quality.shadow);
    this.sun.position.copy(lit).addScaledVector(SUN, 130);
    this.sun.target.position.copy(lit);
    if (this.software && !this.scene.environment) return;
    this.renderer.info.reset();
    this.finish.render(seconds);
    this.adapt(elapsed);
  }

  dispose() {
    this.observer.disconnect();
    this.finish.stop();
    this.chunks?.dispose();
    this.real?.dispose();
    this.floor.geometry.dispose();
    (this.floor.material as THREE.Material).dispose();
    this.cyclist.dispose();
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        (object.material as THREE.Material).dispose();
      }
    });
    this.kit.dispose();
    this.releasePictures();
    this.reflections?.dispose();
    this.picture.dispose();
    release(this.renderer, this.software);
  }
}
