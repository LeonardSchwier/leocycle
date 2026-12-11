import * as THREE from "three";
import type { Camera, Profile, RouteDetail, Scenery } from "../api/types";
import { Cyclist } from "./cyclist";
import { nextDetail } from "./detail";
import { RoadPath, seeded, shortestDelta, wrap } from "./path";
import { RealScenery } from "./real";
import { wind } from "./materials";
import { HORIZON, sky, SUN, surroundings } from "./sky";
import { themeFor } from "./themes";
import { ChunkStreamer, SceneryKit } from "./scenery";

export interface Motion {
  position: number;
  speed: number;
  cadence: number;
  age: number;
  moving: boolean;
}

const QUALITY = {
  low: { ratio: 0.75, shadow: 0, density: 0.35, ahead: 500, fps: 30 },
  balanced: { ratio: 1, shadow: 1024, density: 0.7, ahead: 750, fps: 30 },
  high: { ratio: 2, shadow: 2048, density: 1.1, ahead: 1250, fps: 50 },
};

function mountains(seed: number, radius: number, height: number, colour: number): THREE.Mesh {
  const random = seeded(seed);
  const segments = 96;
  const geometry = new THREE.CylinderGeometry(radius, radius, 1, segments, 1, true);
  const positions = geometry.getAttribute("position");
  const peaks = Array.from({ length: segments }, (_, i) => height * (0.45 + 0.35 * Math.sin(i * 0.37 + seed) + 0.4 * random()));
  for (let i = 0; i < positions.count; i++) {
    const column = (i % (segments + 1)) % segments;
    positions.setY(i, positions.getY(i) > 0 ? peaks[column] : -700);
  }
  const material = new THREE.MeshBasicMaterial({ color: colour, side: THREE.BackSide, fog: false, depthWrite: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -1;
  return mesh;
}

const MAX_LOOK_ASIDE = 0.35;

export function keepInView(eye: THREE.Vector3, focus: THREE.Vector3, rider: THREE.Vector3): THREE.Vector3 {
  const heading = (p: THREE.Vector3) => Math.atan2(p.x - eye.x, p.z - eye.z);
  const aside = Math.atan2(Math.sin(heading(focus) - heading(rider)), Math.cos(heading(focus) - heading(rider)));
  const excess = aside - Math.min(Math.max(aside, -MAX_LOOK_ASIDE), MAX_LOOK_ASIDE);
  return focus.clone().sub(eye).applyAxisAngle(new THREE.Vector3(0, 1, 0), -excess).add(eye);
}

function startArch(path: RoadPath): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.MeshLambertMaterial({ color: 0xf66f2c });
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
  private kit = new SceneryKit();
  private chunks: ChunkStreamer | null = null;
  private real: RealScenery | null = null;
  private lane: number;
  private sea: THREE.Mesh | null = null;
  private cyclist = new Cyclist();
  private sun = new THREE.DirectionalLight(0xffe9c6, 2.7);
  private backdrop = new THREE.Group();
  private floor: THREE.Mesh;
  private reflections: THREE.WebGLRenderTarget;
  private observer: ResizeObserver;
  private quality: (typeof QUALITY)[keyof typeof QUALITY];
  private view: Camera;
  private distance: number;
  private placed = false;
  private ratio: number;
  private step = 0;
  private frames = 0;
  private measured = 0;

  constructor(
    private container: HTMLElement,
    route: RouteDetail,
    options: { quality: Profile["graphics_quality"]; camera: Camera; position: number; scenery: Scenery | null; onContext: (lost: boolean) => void },
  ) {
    this.quality = QUALITY[options.quality];
    this.view = options.camera;
    this.distance = options.position;
    this.path = new RoadPath(route);
    this.lane = route.lane ?? 1.4;
    this.renderer = new THREE.WebGLRenderer({ antialias: options.quality !== "low", powerPreference: "high-performance" });
    this.ratio = Math.min(window.devicePixelRatio, this.quality.ratio);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.shadowMap.enabled = this.quality.shadow > 0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const canvas = this.renderer.domElement;
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      options.onContext(true);
    });
    canvas.addEventListener("webglcontextrestored", () => options.onContext(false));
    container.appendChild(canvas);

    const sight = options.scenery ? this.quality.ahead * 2.2 : this.quality.ahead;
    this.scene.fog = new THREE.Fog(HORIZON, sight * 0.3, sight);
    this.scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x6b6247, 1.15), this.sun, this.sun.target);
    this.reflections = surroundings(this.renderer);
    this.scene.environment = this.reflections.texture;
    this.scene.environmentIntensity = 0.45;
    if (this.quality.shadow) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.setScalar(this.quality.shadow);
      Object.assign(this.sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 260 });
      this.sun.shadow.bias = -0.0005;
      this.sun.shadow.normalBias = 0.05;
    }
    this.backdrop.add(sky());
    if (!options.scenery) this.backdrop.add(mountains(route.seed + 1, 1900, 330, 0x92b0cd), mountains(route.seed + 2, 1500, 140, 0x6f92a8));
    else {
      const { peaks, treeline } = themeFor(options.scenery.theme);
      if (peaks) this.backdrop.add(mountains(route.seed + 1, 1900, 260 * peaks.height, peaks.snow), mountains(route.seed + 2, 1750, 150 * peaks.height, peaks.rock));
      if (treeline !== null) this.backdrop.add(mountains(route.seed + 3, 1500, 24, treeline));
    }
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(1400, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x5f8a42 }));
    this.scene.add(this.backdrop, startArch(this.path), this.cyclist.group);
    const detail = { ahead: this.quality.ahead, density: this.quality.density, shadows: this.quality.shadow > 0 };
    if (options.scenery) {
      this.real = new RealScenery(this.scene, options.scenery, this.kit, detail);
      this.real.update(this.path.point(wrap(this.distance, this.path.length)), Number.POSITIVE_INFINITY);
      if (options.scenery.sea) {
        this.sea = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x2f79a8 }));
        this.sea.position.y = -0.6;
        this.scene.add(this.sea);
      }
    } else {
      this.scene.add(this.floor);
      this.chunks = new ChunkStreamer(this.scene, this.path, this.kit, detail);
      this.chunks.update(wrap(this.distance, this.path.length), 100);
    }
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    this.setCamera(options.camera);
  }

  private resize() {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height) return;
    this.renderer.setSize(width, height);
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
    const ceiling = Math.min(window.devicePixelRatio, this.quality.ratio);
    const next = nextDetail(fps, this.quality.fps, ceiling, { ratio: this.ratio, step: this.step });
    if (next.step > this.step) this.simplify(next.step);
    if (next.ratio === this.ratio) return;
    this.ratio = next.ratio;
    this.renderer.setPixelRatio(next.ratio);
    this.resize();
  }

  private simplify(step: number) {
    this.step = step;
    if (step === 1) this.sun.castShadow = false;
    else (this.real ?? this.chunks)?.reduce();
  }

  frame(seconds: number, motion: Motion) {
    const speed = motion.moving ? motion.speed : 0;
    wind.value += seconds;
    const target = motion.position + speed * Math.min(motion.age, 0.6);
    this.distance += speed * seconds;
    const error = shortestDelta(this.distance, target, this.path.length);
    this.distance = wrap(Math.abs(error) > 60 ? target : this.distance + error * Math.min(seconds * 2.5, 1), this.path.length);
    this.chunks?.update(this.distance);

    const here = this.path.offset(this.distance, this.lane);
    this.real?.update(here);
    this.sea?.position.set(here.x, -0.6, here.z);
    const ahead = this.path.tangent(this.distance);
    this.cyclist.group.position.copy(here);
    this.cyclist.group.position.y += this.real ? 0.05 : 0.02;
    this.cyclist.group.lookAt(here.clone().add(ahead));
    this.cyclist.animate(seconds, speed, motion.moving ? motion.cadence : 0);
    this.cyclist.group.updateMatrixWorld(true);

    if (this.view === "first") {
      this.camera.position.copy(this.cyclist.group.localToWorld(new THREE.Vector3(0, 1.5, -0.24)));
      const focus = this.path.offset(this.distance + 7, this.lane);
      focus.y += 0.1;
      this.camera.lookAt(focus);
    } else {
      const wanted = this.path.offset(this.distance - 3.1, this.lane + 0.85);
      wanted.y = Math.max(wanted.y, here.y) + 1.95;
      if (!this.placed || this.camera.position.distanceTo(wanted) > 30) this.camera.position.copy(wanted);
      else this.camera.position.lerp(wanted, 1 - Math.exp(-seconds * 5));
      const focus = this.path.offset(this.distance + 6, this.lane - 0.2);
      focus.y += 0.7;
      this.camera.lookAt(keepInView(this.camera.position, focus, here));
    }
    this.placed = true;
    this.backdrop.position.set(this.camera.position.x, this.camera.position.y, this.camera.position.z);
    this.floor.position.set(here.x, here.y - 45, here.z);
    this.sun.position.copy(here).addScaledVector(SUN, 130);
    this.sun.target.position.copy(here);
    this.renderer.render(this.scene, this.camera);
    this.adapt(seconds);
  }

  dispose() {
    this.observer.disconnect();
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
    this.reflections.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
