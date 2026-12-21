import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { buildBike, CRANK, CRANK_LENGTH, paints, PEDAL_X, stretch, WHEEL_RADIUS, type Bike } from "./bike";
import { limb, loft, type Section } from "./shapes";
import { SEATED, type Posture } from "./posture";
import { knitted } from "./weave";

const THIGH = 0.45;
const SHIN = 0.45;
const UPPER_ARM = 0.29;
const FOREARM = 0.26;
const HIP = new THREE.Vector3(0, 0.985, -0.16);
const NECK = new THREE.Vector3(0, 1.335, 0.29);
export const JERSEY_LINES = ["LeoCycle", "TEAM"];

const KIT = 0xff5424;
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
    const sunset = context.createLinearGradient(0, 0, 0, 860);
    sunset.addColorStop(0, "#ff9c31");
    sunset.addColorStop(0.3, hex(KIT));
    sunset.addColorStop(1, "#b81f36");
    context.fillStyle = sunset;
    context.fillRect(0, 0, 1024, 1024);
    context.fillStyle = "#18253b";
    context.fillRect(0, 245, 1024, 246);
    context.fillStyle = "#fff4d5";
    for (const y of [224, 505, 537]) context.fillRect(0, y, 1024, 12);
    context.fillStyle = hex(BIB);
    context.fillRect(0, 1024 - 150, 1024, 150);
    context.fillRect(0, 0, 1024, 40);
    context.fillStyle = hex(WHITE);
    context.fillRect(0, 1024 - 158, 1024, 8);
    context.fillStyle = "#1b2130";
    context.fillRect(380, 700, 264, 166);
    context.fillStyle = "#3a4359";
    context.fillRect(380, 700, 264, 6);
    for (const x of [380, 466, 552, 638]) context.fillRect(x, 700, 4, 166);
    context.fillStyle = hex(WHITE);
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.translate(512, 380);
    context.scale(1, 1.6);
    JERSEY_LINES.forEach((line, i) => {
      context.font = `800 ${i ? 62 : 54}px system-ui, sans-serif`;
      context.fillText(line, 0, i * 60 - 28, 250);
    });
  });

const shell = () =>
  painted(512, 256, (context) => {
    context.fillStyle = hex(WHITE);
    context.fillRect(0, 0, 512, 256);
    context.fillStyle = hex(KIT);
    context.fillRect(0, 186, 512, 18);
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

export function reach(from: THREE.Vector3, to: THREE.Vector3, first: number, second: number, pole: THREE.Vector3): THREE.Vector3 {
  const line = to.clone().sub(from);
  const distance = Math.min(line.length(), first + second - 0.001);
  line.normalize();
  const along = (first ** 2 - second ** 2 + distance ** 2) / (2 * distance);
  const out = Math.sqrt(Math.max(first ** 2 - along ** 2, 0));
  const side = pole.clone().addScaledVector(line, -pole.dot(line)).normalize();
  return from.clone().addScaledVector(line, along).addScaledVector(side, out);
}

function creased(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const uvs = geometry.getAttribute("uv");
  for (let i = 0; i < positions.count; i++) {
    const around = uvs.getX(i) * Math.PI * 2;
    const along = uvs.getY(i);
    const back = Math.max(-Math.cos(around), 0);
    const flank = Math.abs(Math.sin(around));
    const waist = Math.exp(-(((along - 0.2) / 0.1) ** 2)) * back * Math.sin(along * 95 + Math.sin(around * 3) * 0.8) * 0.0035;
    const pull = Math.exp(-(((along - 0.62) / 0.12) ** 2)) * flank * Math.sin(along * 60 + around * 4) * 0.0025;
    const pockets = Math.exp(-(((along - 0.23) / 0.06) ** 4)) * back ** 3 * 0.014;
    const depth = waist * (1 - back ** 3) + pull + pockets;
    positions.setXYZ(i, positions.getX(i) + normals.getX(i) * depth, positions.getY(i) + normals.getY(i) * depth, positions.getZ(i) + normals.getZ(i) * depth);
  }
  geometry.computeVertexNormals();
  return geometry;
}

interface Arm {
  side: number;
  shoulder: THREE.Vector3;
  wrist: THREE.Vector3;
  upper: THREE.Mesh;
  fore: THREE.Mesh;
  elbow: THREE.Mesh;
}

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
  private body = new THREE.Group();
  private torso = new THREE.Group();
  private upper = new THREE.Group();
  private neck = new THREE.Group();
  private arms: Arm[] = [];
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
    this.upper.position.copy(HIP).negate();
    this.torso.add(this.upper);
    this.rider.add(this.torso);
    this.body.add(this.bike.group, this.rider);
    this.group.add(this.body);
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
      { at: [0, 0.94, -0.215], rx: 0.07, ry: 0.05 },
      { at: [0, 0.975, -0.19], rx: 0.13, ry: 0.096 },
      { at: [0, 1.045, -0.09], rx: 0.132, ry: 0.096 },
      { at: [0, 1.12, 0.0], rx: 0.146, ry: 0.104 },
      { at: [0, 1.2, 0.1], rx: 0.178, ry: 0.115 },
      { at: [0, 1.265, 0.185], rx: 0.184, ry: 0.106 },
      { at: [0, 1.3, 0.24], rx: 0.158, ry: 0.082 },
      { at: [0, 1.322, 0.278], rx: 0.09, ry: 0.06 },
      { at: [0, 1.345, 0.305], rx: 0.045, ry: 0.04 },
    ];
    this.add(creased(loft(spine, 44, 6)), this.materials.jersey);
    for (const side of [-1, 1]) {
      const blade = this.add(new THREE.SphereGeometry(0.07, 18, 12).scale(1, 0.55, 1.25), this.materials.kit, [side * 0.085, 1.285, 0.185]);
      blade.rotation.set(-0.62, 0, side * 0.18);
      const trapezius = this.add(new THREE.SphereGeometry(1, 18, 10), this.materials.kit);
      stretch(trapezius, new THREE.Vector3(side * 0.03, 1.335, 0.285), new THREE.Vector3(side * 0.165, 1.29, 0.235));
      trapezius.scale.set(0.05, trapezius.scale.y * 0.62, 0.036);
    }
  }

  private buildArms() {
    const { kit, skin, bib, limb: coloured } = this.materials;
    const upperArm = limb([[0.056, 0], [0.053, 0.25], [0.048, 0.52], [0.046, 0.55], [0.043, 0.6], [0.04, 0.85], [0.035, 1]], (share) => (share < 0.41 ? KIT : share < 0.52 ? BIB : share < 0.56 ? WHITE : SKIN), 16);
    const forearm = limb([[0.034, 0], [0.039, 0.22], [0.034, 0.55], [0.025, 0.9], [0.023, 1]], () => SKIN, 14);
    const joint = new THREE.SphereGeometry(0.034, 12, 8);
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Vector3(side * 0.172, 1.285, 0.24);
      const wrist = new THREE.Vector3(side * 0.198, 0.985, 0.56);
      this.add(new THREE.SphereGeometry(0.054, 18, 12).scale(1, 0.95, 1.15), kit, shoulder.toArray());
      this.arms.push({
        side,
        shoulder,
        wrist,
        upper: this.add(upperArm, coloured, undefined, this.rider),
        fore: this.add(forearm, coloured, undefined, this.rider),
        elbow: this.add(joint, skin, undefined, this.rider),
      });
      const grip = new THREE.Vector3(side * 0.2, 0.962, 0.618);
      const palm = this.add(new RoundedBoxGeometry(0.05, 0.034, 0.088, 3, 0.016), bib, wrist.clone().lerp(grip, 0.55).toArray(), this.rider);
      palm.lookAt(grip);
      const fingers: Section[] = [
        { at: [side * 0.2, 0.968, 0.628], rx: 0.024, ry: 0.012 },
        { at: [side * 0.2, 0.945, 0.648], rx: 0.024, ry: 0.012 },
        { at: [side * 0.2, 0.915, 0.638], rx: 0.022, ry: 0.011 },
      ];
      this.add(loft(fingers, 10, 3), bib, undefined, this.rider);
    }
  }

  private buildHead() {
    const { skin, hair, helmet, white, lens, bib } = this.materials;
    const head = new THREE.Group();
    head.position.set(0, -0.06, 0.035).sub(NECK);
    this.neck.position.copy(NECK);
    this.neck.add(head);
    this.upper.add(this.neck);
    const neck: Section[] = [
      { at: [0, 1.32, 0.275], rx: 0.055, ry: 0.05 },
      { at: [0, 1.395, 0.31], rx: 0.044, ry: 0.044 },
      { at: [0, 1.45, 0.33], rx: 0.04, ry: 0.042 },
    ];
    this.add(loft(neck, 16, 4), skin);
    this.add(new THREE.SphereGeometry(0.082, 24, 18).scale(0.92, 1.06, 1.05), skin, [0, 1.485, 0.325], head);
    this.add(new THREE.SphereGeometry(0.084, 20, 14).scale(0.95, 0.82, 0.95), hair, [0, 1.492, 0.31], head);
    this.add(new THREE.SphereGeometry(0.05, 14, 10).scale(1.1, 0.7, 0.75), hair, [0, 1.445, 0.272], head);
    this.add(new THREE.SphereGeometry(0.014, 10, 8), skin, [0, 1.47, 0.41], head);
    for (const side of [-1, 1]) {
      this.add(new THREE.SphereGeometry(0.019, 10, 8).scale(0.6, 1.2, 0.9), skin, [side * 0.077, 1.478, 0.31], head);
      this.add(new THREE.BoxGeometry(0.004, 0.006, 0.09), white, [side * 0.082, 1.492, 0.36], head);
    }
    const visor = new THREE.SphereGeometry(0.09, 28, 8, Math.PI / 2 - 1, 2, Math.PI / 2 - 0.12, 0.3);
    this.add(visor, lens, [0, 1.483, 0.322], head);

    const cap = new THREE.SphereGeometry(0.104, 44, 24, 0, Math.PI * 2, 0, Math.PI * 0.6);
    const positions = cap.getAttribute("position");
    for (let i = 0; i < positions.count; i++) {
      const [x, y, z] = [positions.getX(i), positions.getY(i), positions.getZ(i)];
      const back = Math.max(-z / 0.104, 0);
      const low = Math.max(1 - y / 0.104, 0);
      positions.setXYZ(i, x * (1.0 - 0.08 * back * low), y * 0.86 - 0.01 * back * low, z * (1.14 + 0.1 * back * low));
    }
    cap.computeVertexNormals();
    const lid = this.add(cap, helmet, [0, 1.5, 0.312], head);
    lid.rotation.x = 0.12;
    const cradle = this.add(new THREE.TorusGeometry(0.06, 0.006, 6, 18, Math.PI), bib, [0, 1.47, 0.245], head);
    cradle.rotation.set(-0.5, 0, 0);
    for (const side of [-1, 1]) this.add(new THREE.BoxGeometry(0.004, 0.1, 0.007), bib, [side * 0.08, 1.44, 0.335], head).rotation.x = 0.3;
  }

  private buildLegs() {
    const { limb: coloured, white, bib } = this.materials;
    const thigh = limb([[0.064, 0], [0.079, 0.14], [0.08, 0.4], [0.066, 0.66], [0.05, 0.86], [0.044, 1]], (share) => (share < 0.8 ? BIB : share < 0.83 ? WHITE : SKIN));
    const shin = limb([[0.044, 0], [0.05, 0.1], [0.06, 0.24], [0.056, 0.36], [0.038, 0.6], [0.027, 0.84], [0.03, 1]], (share) => (share < 0.66 ? SKIN : WHITE));
    const joint = new THREE.SphereGeometry(0.043, 14, 10);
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

  animate(seconds: number, speed: number, cadence: number, posture: Posture = SEATED) {
    this.bike.wheels.forEach((wheel) => (wheel.rotation.x += (speed / WHEEL_RADIUS) * seconds));
    this.crank += (cadence / 60) * Math.PI * 2 * seconds;
    this.bike.crank.rotation.x = this.crank;
    const { aero, upright, standing } = posture;
    const rock = Math.sin(this.crank);
    const sway = standing * 0.1 * rock;
    const lift = new THREE.Vector3(0, 0.12 * standing - 0.01 * aero, 0.2 * standing + 0.025 * aero);
    const pitch = 0.2 * aero - 0.1 * upright - 0.15 * standing;
    this.body.rotation.z = sway;
    this.torso.position.copy(HIP).add(lift);
    this.torso.position.y += Math.sin(this.crank * 2) * (0.003 + 0.012 * standing);
    this.torso.rotation.set(pitch, 0, rock * 0.02 * (1 - standing) - sway * 0.8);
    this.neck.rotation.x = -pitch * 0.8;
    this.torso.updateMatrix();
    this.upper.updateMatrix();
    for (const { side, shoulder, wrist, upper, fore, elbow } of this.arms) {
      const joint = shoulder.clone().applyMatrix4(this.upper.matrix).applyMatrix4(this.torso.matrix);
      const bend = reach(joint, wrist, UPPER_ARM, FOREARM, new THREE.Vector3(side * 0.22, -0.4, -0.8));
      stretch(upper, joint, bend);
      stretch(fore, bend, wrist);
      elbow.position.copy(bend);
    }
    for (const { side, thigh, shin, knee, foot } of this.legs) {
      const angle = this.crank + (side > 0 ? 0 : Math.PI);
      const pedal = new THREE.Vector3(side * PEDAL_X, CRANK[1] - Math.sin(angle) * CRANK_LENGTH, Math.cos(angle) * CRANK_LENGTH);
      this.bike.pedals[side > 0 ? 1 : 0].position.copy(pedal);
      foot.position.copy(pedal).add(new THREE.Vector3(0, 0.035, 0));
      foot.rotation.x = 0.2 + Math.sin(angle - 0.4) * 0.2;
      foot.updateMatrix();
      const ankle = new THREE.Vector3(0, 0.05, -0.065).applyMatrix4(foot.matrix);
      const hip = new THREE.Vector3(side * 0.086, -Math.sin(angle) * (0.004 + 0.02 * standing), 0).add(HIP).add(lift);
      const joint = reach(hip, ankle, THIGH, SHIN, new THREE.Vector3(side * 0.06, 0, 1));
      stretch(thigh, hip, joint);
      stretch(shin, joint, ankle);
      knee.position.copy(joint);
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
