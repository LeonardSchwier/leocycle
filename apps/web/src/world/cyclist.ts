import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { buildBike, CRANK, CRANK_LENGTH, paints, PEDAL_X, stretch, WHEEL_RADIUS, type Bike } from "./bike";
import { limb, loft, type Section } from "./shapes";
import { knitted } from "./weave";

const THIGH = 0.45;
const SHIN = 0.45;
export const JERSEY_LINES = ["LeoCycle", "TEAM"];

const KIT = 0x232a3b;
const BIB = 0x121317;
const SKIN = 0xc78a68;
const WHITE = 0xf7f7f4;
const hex = (value: number) => `#${value.toString(16).padStart(6, "0")}`;

function painted(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context) draw(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const jersey = () =>
  painted(1024, 1024, (context) => {
    context.fillStyle = hex(KIT);
    context.fillRect(0, 0, 1024, 1024);
    context.fillStyle = hex(BIB);
    context.fillRect(0, 1024 - 150, 1024, 150);
    context.fillRect(0, 0, 1024, 40);
    context.fillStyle = hex(WHITE);
    context.fillRect(0, 1024 - 158, 1024, 8);
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.translate(512, 420);
    context.scale(1, 1.75);
    JERSEY_LINES.forEach((line, i) => {
      context.font = `800 ${i ? 84 : 74}px system-ui, sans-serif`;
      context.fillText(line, 0, i * 82 - 38, 330);
    });
  });

const shell = () =>
  painted(512, 256, (context) => {
    context.fillStyle = hex(WHITE);
    context.fillRect(0, 0, 512, 256);
    context.strokeStyle = "#22252b";
    context.lineCap = "round";
    for (let i = 0; i < 12; i++) {
      context.lineWidth = i % 2 ? 9 : 14;
      context.beginPath();
      context.moveTo(i * 43 + 20, 40);
      context.quadraticCurveTo(i * 43 + 34, 85, i * 43 + 20, i % 2 ? 125 : 150);
      context.stroke();
    }
  });

interface Leg {
  side: number;
  thigh: THREE.Mesh;
  shin: THREE.Mesh;
  knee: THREE.Mesh;
  foot: THREE.Group;
}

export class Cyclist {
  readonly group = new THREE.Group();
  private bike: Bike;
  private rider = new THREE.Group();
  private upper = new THREE.Group();
  private legs: Leg[] = [];
  private crank = 0;
  private paint = paints();
  private textures = [jersey(), shell()];
  private knit = knitted([48, 36]);
  private materials = {
    jersey: new THREE.MeshPhysicalMaterial({ map: this.textures[0], roughness: 0.72, sheen: 0.6, sheenRoughness: 0.45, sheenColor: 0x7b8498, normalMap: this.knit, normalScale: new THREE.Vector2(0.35, 0.35) }),
    kit: new THREE.MeshPhysicalMaterial({ color: KIT, roughness: 0.72, sheen: 0.6, sheenRoughness: 0.45, sheenColor: 0x7b8498, normalMap: this.knit, normalScale: new THREE.Vector2(0.35, 0.35) }),
    bib: new THREE.MeshPhysicalMaterial({ color: BIB, roughness: 0.55, sheen: 0.8, sheenRoughness: 0.35, sheenColor: 0x5a5f6b }),
    skin: new THREE.MeshPhysicalMaterial({ color: SKIN, roughness: 0.58, sheen: 0.25, sheenRoughness: 0.6, sheenColor: 0xd9a080 }),
    hair: new THREE.MeshStandardMaterial({ color: 0x3d2a1e, roughness: 0.9 }),
    limb: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.6, sheen: 0.4, sheenRoughness: 0.5, sheenColor: 0x8a7468 }),
    helmet: new THREE.MeshPhysicalMaterial({ map: this.textures[1], roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.06 }),
    white: new THREE.MeshPhysicalMaterial({ color: WHITE, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.15 }),
    lens: new THREE.MeshStandardMaterial({ color: 0x31435c, roughness: 0.06, metalness: 0.95 }),
  };

  constructor(plain = false) {
    if (plain) for (const material of [...Object.values(this.materials), ...Object.values(this.paint)]) if (material instanceof THREE.MeshPhysicalMaterial) Object.assign(material, { sheen: 0, clearcoat: 0 });
    this.bike = buildBike(this.paint);
    this.buildTorso();
    this.buildArms();
    this.buildHead();
    this.buildLegs();
    this.rider.add(this.upper);
    this.group.add(this.bike.group, this.rider);
    this.group.traverse((object) => (object.castShadow = true));
    this.animate(0, 0, 0);
  }

  private add(geometry: THREE.BufferGeometry, material: THREE.Material, at?: [number, number, number], to: THREE.Object3D = this.upper): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    if (at) mesh.position.set(...at);
    to.add(mesh);
    return mesh;
  }

  private buildTorso() {
    const spine: Section[] = [
      { at: [0, 0.945, -0.195], rx: 0.05, ry: 0.04 },
      { at: [0, 0.99, -0.165], rx: 0.128, ry: 0.092 },
      { at: [0, 1.085, -0.09], rx: 0.112, ry: 0.08 },
      { at: [0, 1.19, 0.015], rx: 0.14, ry: 0.098 },
      { at: [0, 1.28, 0.12], rx: 0.19, ry: 0.112 },
      { at: [0, 1.335, 0.2], rx: 0.2, ry: 0.086 },
      { at: [0, 1.37, 0.235], rx: 0.11, ry: 0.062 },
      { at: [0, 1.395, 0.258], rx: 0.05, ry: 0.045 },
    ];
    this.add(loft(spine, 40, 5), this.materials.jersey);
  }

  private buildArms() {
    const { kit, skin, white, bib } = this.materials;
    for (const side of [-1, 1]) {
      const sleeve: Section[] = [
        { at: [side * 0.12, 1.315, 0.19], rx: 0.068, ry: 0.068 },
        { at: [side * 0.19, 1.275, 0.23], rx: 0.06, ry: 0.058 },
        { at: [side * 0.228, 1.19, 0.31], rx: 0.046, ry: 0.044 },
      ];
      const arm: Section[] = [
        { at: [side * 0.228, 1.19, 0.31], rx: 0.043, ry: 0.041 },
        { at: [side * 0.242, 1.11, 0.375], rx: 0.031, ry: 0.031 },
        { at: [side * 0.232, 1.055, 0.43], rx: 0.039, ry: 0.037 },
        { at: [side * 0.202, 0.955, 0.565], rx: 0.019, ry: 0.019 },
      ];
      this.add(loft(sleeve, 16, 5), kit);
      this.add(loft(arm, 14, 5), skin);
      this.add(new THREE.TorusGeometry(0.039, 0.006, 6, 20), white, [side * 0.228, 1.19, 0.31]).lookAt(side * 0.236, 1.14, 0.355);
      const palm = this.add(new RoundedBoxGeometry(0.045, 0.036, 0.075, 3, 0.017), bib, [side * 0.2, 0.952, 0.59]);
      palm.rotation.x = -0.25;
      const thumb: Section[] = [
        { at: [side * 0.185, 0.945, 0.585], rx: 0.011, ry: 0.011 },
        { at: [side * 0.172, 0.92, 0.615], rx: 0.009, ry: 0.009 },
      ];
      this.add(loft(thumb, 8, 3), bib);
    }
  }

  private buildHead() {
    const { skin, hair, helmet, white, lens, bib } = this.materials;
    const neck: Section[] = [
      { at: [0, 1.37, 0.24], rx: 0.048, ry: 0.048 },
      { at: [0, 1.44, 0.3], rx: 0.04, ry: 0.042 },
    ];
    this.add(loft(neck, 16, 3), skin);
    this.add(new THREE.SphereGeometry(0.082, 24, 18).scale(0.95, 1.08, 1), skin, [0, 1.485, 0.325]);
    this.add(new THREE.SphereGeometry(0.084, 20, 14).scale(0.98, 0.8, 0.9), hair, [0, 1.49, 0.305]);
    this.add(new THREE.SphereGeometry(0.052, 14, 10).scale(1.15, 0.8, 0.8), hair, [0, 1.442, 0.37]);
    this.add(new THREE.SphereGeometry(0.014, 10, 8), skin, [0, 1.48, 0.41]);
    for (const side of [-1, 1]) {
      this.add(new THREE.SphereGeometry(0.019, 10, 8).scale(0.6, 1.2, 0.9), skin, [side * 0.08, 1.478, 0.31]);
      this.add(new THREE.BoxGeometry(0.004, 0.006, 0.09), white, [side * 0.082, 1.5, 0.358]);
    }
    const visor = new THREE.SphereGeometry(0.088, 28, 8, Math.PI / 2 - 1, 2, Math.PI / 2 - 0.2, 0.34);
    this.add(visor, lens, [0, 1.49, 0.328]);

    const cap = new THREE.SphereGeometry(0.112, 40, 22, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const positions = cap.getAttribute("position");
    for (let i = 0; i < positions.count; i++) {
      const [x, y, z] = [positions.getX(i), positions.getY(i), positions.getZ(i)];
      const tail = z < 0 ? 1 + 0.28 * (-z / 0.112) * (1 - Math.abs(y) / 0.112) : 1;
      positions.setXYZ(i, x * (1 - 0.12 * Math.max(-z / 0.112, 0)), y * 0.92 + (z > 0 ? 0 : 0.012 * (-z / 0.112)), z * 1.22 * tail);
    }
    cap.computeVertexNormals();
    const lid = this.add(cap, helmet, [0, 1.52, 0.305]);
    lid.rotation.x = 0.16;
    for (const side of [-1, 1]) this.add(new THREE.BoxGeometry(0.004, 0.11, 0.008), bib, [side * 0.083, 1.455, 0.34]).rotation.x = 0.35;
  }

  private buildLegs() {
    const { limb: coloured, white, bib } = this.materials;
    const thigh = limb([[0.068, 0], [0.093, 0.16], [0.084, 0.42], [0.063, 0.72], [0.052, 0.86], [0.047, 1]], (share) => (share < 0.8 ? BIB : share < 0.83 ? WHITE : SKIN));
    const shin = limb([[0.047, 0], [0.064, 0.17], [0.062, 0.3], [0.04, 0.56], [0.028, 0.82], [0.03, 1]], (share) => (share < 0.66 ? SKIN : WHITE));
    const joint = new THREE.SphereGeometry(0.046, 14, 10);
    for (const side of [-1, 1]) {
      const leg: Leg = {
        side,
        thigh: this.add(thigh, coloured, undefined, this.rider),
        shin: this.add(shin, coloured, undefined, this.rider),
        knee: this.add(joint, this.materials.skin, undefined, this.rider),
        foot: new THREE.Group(),
      };
      this.add(new RoundedBoxGeometry(0.082, 0.058, 0.19, 4, 0.027), white, [0, 0.012, 0.015], leg.foot);
      this.add(new RoundedBoxGeometry(0.084, 0.016, 0.195, 2, 0.007), bib, [0, -0.02, 0.015], leg.foot);
      this.add(new THREE.CylinderGeometry(0.033, 0.038, 0.05, 14), white, [0, 0.055, -0.045], leg.foot);
      this.rider.add(leg.foot);
      this.legs.push(leg);
    }
  }

  setFirstPerson(first: boolean) {
    this.rider.visible = !first;
  }

  animate(seconds: number, speed: number, cadence: number) {
    this.bike.wheels.forEach((wheel) => (wheel.rotation.x += (speed / WHEEL_RADIUS) * seconds));
    this.crank += (cadence / 60) * Math.PI * 2 * seconds;
    this.bike.crank.rotation.x = this.crank;
    this.upper.position.y = Math.sin(this.crank * 2) * 0.004;
    this.upper.rotation.z = Math.sin(this.crank) * 0.012;
    this.upper.position.x = Math.sin(this.crank) * 0.012;
    for (const { side, thigh, shin, knee, foot } of this.legs) {
      const angle = this.crank + (side > 0 ? 0 : Math.PI);
      const pedal = new THREE.Vector3(side * PEDAL_X, CRANK[1] - Math.sin(angle) * CRANK_LENGTH, Math.cos(angle) * CRANK_LENGTH);
      this.bike.pedals[side > 0 ? 1 : 0].position.copy(pedal);
      const ankle = pedal.clone().add(new THREE.Vector3(0, 0.085, -0.055));
      const hip = new THREE.Vector3(side * 0.095, 0.99, -0.15);
      const reach = ankle.clone().sub(hip);
      const distance = Math.min(reach.length(), THIGH + SHIN - 0.001);
      reach.normalize();
      const along = (THIGH ** 2 - SHIN ** 2 + distance ** 2) / (2 * distance);
      const bend = Math.sqrt(Math.max(THIGH ** 2 - along ** 2, 0));
      const forward = new THREE.Vector3(0, -reach.z, reach.y).normalize();
      if (forward.z < 0) forward.negate();
      const joint = hip.clone().addScaledVector(reach, along).addScaledVector(forward, bend);
      stretch(thigh, hip, joint);
      stretch(shin, joint, ankle);
      knee.position.copy(joint);
      foot.position.copy(pedal).add(new THREE.Vector3(0, 0.035, 0));
      foot.rotation.x = 0.18 + Math.sin(angle) * 0.16;
    }
  }

  dispose() {
    this.group.traverse((object) => object instanceof THREE.Mesh && object.geometry.dispose());
    Object.values(this.materials).forEach((material) => material.dispose());
    Object.values(this.paint).forEach((material) => {
      material.map?.dispose();
      if ("normalMap" in material) material.normalMap?.dispose();
      material.dispose();
    });
    this.textures.forEach((texture) => texture.dispose());
    this.knit.dispose();
  }
}
