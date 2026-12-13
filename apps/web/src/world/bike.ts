import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { loft } from "./shapes";
import { woven, wrapped } from "./weave";

export const WHEEL_RADIUS = 0.34;
export const CRANK: [number, number, number] = [0, 0.29, 0];
export const CRANK_LENGTH = 0.17;
export const PEDAL_X = 0.13;

type Point = [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);

export function stretch(mesh: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  const direction = b.clone().sub(a);
  mesh.position.copy(a).addScaledVector(direction, 0.5);
  mesh.scale.y = direction.length();
  mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
}

export function paints() {
  return {
    frame: new THREE.MeshPhysicalMaterial({ color: 0xf4f4f1, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.08 }),
    carbon: new THREE.MeshPhysicalMaterial({ color: 0x1a1c21, roughness: 0.45, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.12, normalMap: woven([10, 10]), normalScale: new THREE.Vector2(0.5, 0.5) }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x101113, roughness: 0.85 }),
    tyre: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }),
    tape: new THREE.MeshPhysicalMaterial({ color: 0x1b1c1f, roughness: 0.75, sheen: 0.4, sheenRoughness: 0.6, sheenColor: 0x50535a, normalMap: wrapped([36, 1]) }),
    steel: new THREE.MeshStandardMaterial({ color: 0xc7ccd4, roughness: 0.25, metalness: 0.95 }),
    screen: new THREE.MeshBasicMaterial({ map: display() }),
  };
}

function display(): THREE.Texture {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [128, 192];
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#14191c";
    context.fillRect(0, 0, 128, 192);
    context.fillStyle = "#e9eef0";
    for (const [x, y, width, height] of [[20, 18, 88, 34], [30, 78, 68, 26]]) context.fillRect(x, y, width, height);
    context.strokeStyle = "#3a454b";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(8, 66);
    context.lineTo(120, 66);
    context.moveTo(8, 118);
    context.lineTo(120, 118);
    context.stroke();
    context.fillStyle = "#59d7a0";
    context.beginPath();
    context.moveTo(8, 184);
    [[8, 168], [30, 160], [52, 164], [74, 146], [96, 140], [120, 150], [120, 184]].forEach(([x, y]) => context.lineTo(x, y));
    context.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.center.set(0.5, 0.5);
  texture.rotation = Math.PI;
  return texture;
}

const TREAD = 0x16171a;
const SIDEWALL = 0x9b774c;

function tyre(): THREE.BufferGeometry {
  const profile = Array.from({ length: 25 }, (_, i) => {
    const angle = (i / 24) * Math.PI * 2;
    return new THREE.Vector2(WHEEL_RADIUS - 0.013 + Math.cos(angle) * 0.013, Math.sin(angle) * 0.0135);
  });
  const geometry = new THREE.LatheGeometry(profile, 72).rotateZ(Math.PI / 2);
  const positions = geometry.getAttribute("position");
  const colours = new Float32Array(positions.count * 3);
  const [tread, wall] = [new THREE.Color(TREAD), new THREE.Color(SIDEWALL)];
  for (let i = 0; i < positions.count; i++) {
    const out = Math.hypot(positions.getY(i), positions.getZ(i)) - (WHEEL_RADIUS - 0.013);
    (out > 0.006 || out < -0.008 ? tread : wall).toArray(colours, i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  return geometry;
}

export type Paints = ReturnType<typeof paints>;

function rod(a: Point, b: Point, radius: number, material: THREE.Material, segments = 10): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, segments), material);
  stretch(mesh, new THREE.Vector3(...a), new THREE.Vector3(...b));
  return mesh;
}

function tube(path: Point[], radii: [number, number][], material: THREE.Material): THREE.Mesh {
  const sections = path.map((at, i) => ({ at, rx: radii[Math.min(i, radii.length - 1)][0], ry: radii[Math.min(i, radii.length - 1)][1] }));
  return new THREE.Mesh(loft(sections, 12, 5), material);
}

function bend(points: Point[], radius: number, material: THREE.Material): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, "catmullrom", 0.3);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, 36, radius, 8), material);
}

function wheel(z: number, paint: Paints, depth: number): THREE.Group {
  const group = new THREE.Group();
  group.position.set(0, WHEEL_RADIUS, z);
  const inner = 0.318 - depth;
  const section = [[inner, -0.007], [inner + depth * 0.45, -0.0135], [0.312, -0.0125], [0.318, 0], [0.312, 0.0125], [inner + depth * 0.45, 0.0135], [inner, 0.007], [inner, -0.007]];
  const rim = new THREE.LatheGeometry(section.map(([r, y]) => new THREE.Vector2(r, y)), 64).rotateZ(Math.PI / 2);
  group.add(new THREE.Mesh(rim, paint.carbon));
  group.add(new THREE.Mesh(tyre(), paint.tyre));
  group.add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.07, 14).rotateZ(Math.PI / 2), paint.carbon));
  const spoke = new THREE.CylinderGeometry(0.0017, 0.0017, 0.25, 4).translate(0, 0.14, 0);
  for (let i = 0; i < 24; i++) {
    const mesh = new THREE.Mesh(spoke, paint.steel);
    mesh.rotation.x = (i / 24) * Math.PI * 2;
    mesh.position.x = i % 2 ? 0.018 : -0.018;
    group.add(mesh);
  }
  return group;
}

export interface Bike {
  group: THREE.Group;
  wheels: THREE.Group[];
  crank: THREE.Group;
  pedals: THREE.Mesh[];
}

export function buildBike(paint: Paints): Bike {
  const group = new THREE.Group();
  const { frame, carbon, rubber, tape, steel, screen } = paint;
  const wheels = [wheel(-0.42, paint, 0.085), wheel(0.58, paint, 0.065)];
  group.add(...wheels);

  group.add(tube([CRANK, [0, 0.55, -0.075], [0, 0.8, -0.15]], [[0.02, 0.034], [0.018, 0.028], [0.017, 0.022]], frame));
  group.add(tube([[0, 0.795, -0.148], [0, 0.835, 0.13], [0, 0.855, 0.4]], [[0.017, 0.016], [0.019, 0.018], [0.023, 0.022]], frame));
  group.add(tube([CRANK, [0, 0.5, 0.23], [0, 0.72, 0.44]], [[0.028, 0.042], [0.025, 0.036], [0.027, 0.034]], frame));
  group.add(tube([[0, 0.69, 0.446], [0, 0.875, 0.395]], [[0.028, 0.032], [0.025, 0.028]], frame));
  for (const x of [-0.04, 0.04]) {
    group.add(tube([[x / 3, 0.29, 0], [x, 0.31, -0.2], [x * 1.3, WHEEL_RADIUS, -0.42]], [[0.016, 0.022], [0.011, 0.016], [0.009, 0.011]], frame));
    group.add(tube([[x / 3, 0.68, -0.12], [x, 0.55, -0.24], [x * 1.3, WHEEL_RADIUS, -0.42]], [[0.01, 0.012], [0.008, 0.01], [0.008, 0.01]], frame));
    group.add(tube([[x * 0.6, 0.69, 0.446], [x, 0.52, 0.52], [x, WHEEL_RADIUS, 0.58]], [[0.016, 0.027], [0.011, 0.02], [0.008, 0.012]], frame));
  }

  group.add(tube([[0, 0.78, -0.146], [0, 0.91, -0.188]], [[0.012, 0.02]], carbon));
  group.add(tube([[0, 0.928, -0.3], [0, 0.924, -0.22], [0, 0.918, -0.1], [0, 0.915, -0.03]], [[0.062, 0.014], [0.07, 0.017], [0.026, 0.015], [0.014, 0.01]], rubber));
  group.add(rod([0, 0.865, 0.398], [0, 0.915, 0.5], 0.017, carbon));
  group.add(rod([-0.19, 0.918, 0.5], [0.19, 0.918, 0.5], 0.0135, carbon));
  for (const x of [-0.2, 0.2]) {
    group.add(bend([[x * 0.92, 0.918, 0.5], [x, 0.915, 0.56], [x, 0.895, 0.605], [x, 0.82, 0.6], [x, 0.79, 0.54], [x, 0.795, 0.49]], 0.0155, tape));
    const hood = new THREE.Mesh(new RoundedBoxGeometry(0.036, 0.05, 0.075, 3, 0.016), rubber);
    hood.position.set(x, 0.925, 0.6);
    hood.rotation.x = -0.35;
    group.add(hood, tube([[x, 0.93, 0.63], [x, 0.87, 0.65], [x, 0.83, 0.625]], [[0.006, 0.01]], carbon));
  }
  const computer = new THREE.Mesh(new RoundedBoxGeometry(0.058, 0.018, 0.09, 3, 0.006), carbon);
  computer.position.set(0, 0.935, 0.56);
  const display = new THREE.Mesh(new THREE.PlaneGeometry(0.044, 0.066).rotateX(-Math.PI / 2), screen);
  display.position.y = 0.0095;
  computer.add(display);
  group.add(computer);

  const bottle = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.033, 0], [0.035, 0.12], [0.03, 0.14], [0.035, 0.16], [0.016, 0.19], [0, 0.2]].map(([r, y]) => new THREE.Vector2(r, y)), 14), frame);
  bottle.position.set(0, 0.37, 0.1);
  bottle.rotation.x = 0.82;
  group.add(bottle);

  const cassette = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.02, 0.04, 20).rotateZ(Math.PI / 2), steel);
  cassette.position.set(0.045, WHEEL_RADIUS, -0.42);
  group.add(cassette, tube([[0.055, 0.33, -0.42], [0.058, 0.27, -0.39], [0.058, 0.22, -0.42]], [[0.008, 0.012]], carbon));
  for (const [a, b] of [[[0.05, 0.39, -0.42], [0.05, 0.395, 0]], [[0.058, 0.22, -0.42], [0.05, 0.185, 0]]] as [Point, Point][]) group.add(rod(a, b, 0.004, carbon, 5));

  const crank = new THREE.Group();
  crank.position.set(...CRANK);
  crank.add(new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.007, 8, 40).rotateY(Math.PI / 2).translate(0.05, 0, 0), carbon));
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.095, 0.018).translate(0.05, 0.048, 0), carbon);
    arm.rotation.x = (i * Math.PI) / 2 + 0.4;
    crank.add(arm);
  }
  for (const side of [-1, 1]) crank.add(rod([side * 0.06, 0, 0], [side * 0.075, 0, side * CRANK_LENGTH], 0.012, carbon));
  group.add(crank);
  const pedals = [-1, 1].map(() => new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.016, 0.085, 2, 0.006), carbon));
  group.add(...pedals);
  return { group, wheels, crank, pedals };
}
