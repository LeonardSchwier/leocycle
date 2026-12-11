import * as THREE from "three";

const WHEEL_RADIUS = 0.34;
const THIGH = 0.45;
const SHIN = 0.45;
const UP = new THREE.Vector3(0, 1, 0);
const LEAN = Math.atan2(0.34, 0.37);
export const JERSEY_LINES = ["LeoCycle", "TEAM"];

type Point = [number, number, number];

function lettering(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (context) {
    context.fillStyle = "#ffffff";
    context.textAlign = "center";
    context.textBaseline = "middle";
    JERSEY_LINES.forEach((line, i) => {
      context.font = `800 ${i ? 118 : 100}px system-ui, sans-serif`;
      context.fillText(line, 256, 190 + i * 130, 400);
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export class Cyclist {
  readonly group = new THREE.Group();
  private wheels: THREE.Group[] = [];
  private torso = new THREE.Group();
  private legs: { side: number; thigh: THREE.Mesh; shin: THREE.Mesh; sock: THREE.Mesh; foot: THREE.Mesh }[] = [];
  private print = lettering();
  private crank = 0;
  private materials = {
    frame: new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.3, metalness: 0.15 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x111215, roughness: 0.6 }),
    rim: new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.35, metalness: 0.4, side: THREE.DoubleSide }),
    metal: new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.3, metalness: 0.8 }),
    jersey: new THREE.MeshStandardMaterial({ color: 0x232733, roughness: 0.85 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf7f7f4, roughness: 0.45 }),
    skin: new THREE.MeshStandardMaterial({ color: 0xc98f6b, roughness: 0.8 }),
    hair: new THREE.MeshStandardMaterial({ color: 0x4a3324, roughness: 0.9 }),
    lens: new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.1, metalness: 0.9 }),
    screen: new THREE.MeshBasicMaterial({ color: 0x59d7a0 }),
    print: new THREE.MeshBasicMaterial({ map: this.print, transparent: true }),
  };

  constructor() {
    this.buildWheels();
    this.buildBike();
    this.buildRider();
    this.group.traverse((object) => (object.castShadow = true));
    this.animate(0, 0, 0);
  }

  private buildWheels() {
    const { dark, rim, metal } = this.materials;
    for (const z of [-0.42, 0.58]) {
      const wheel = new THREE.Group();
      wheel.position.set(0, WHEEL_RADIUS, z);
      wheel.add(new THREE.Mesh(new THREE.TorusGeometry(WHEEL_RADIUS - 0.015, 0.018, 8, 48).rotateY(Math.PI / 2), dark));
      wheel.add(new THREE.Mesh(new THREE.RingGeometry(WHEEL_RADIUS - 0.085, WHEEL_RADIUS - 0.028, 48).rotateY(Math.PI / 2), rim));
      for (let i = 0; i < 9; i++) {
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, (WHEEL_RADIUS - 0.08) * 2, 4), metal);
        spoke.rotation.x = (i / 9) * Math.PI;
        wheel.add(spoke);
      }
      this.wheels.push(wheel);
      this.group.add(wheel);
    }
  }

  private buildBike() {
    const { frame, dark, screen, metal } = this.materials;
    const bottom: Point = [0, 0.29, 0];
    const seat: Point = [0, 0.8, -0.15];
    const headTop: Point = [0, 0.86, 0.4];
    const headBottom: Point = [0, 0.7, 0.45];
    const front: Point = [0, WHEEL_RADIUS, 0.58];
    const tubes: [Point, Point, number, number][] = [
      [bottom, seat, 0.022, 1.9], [seat, headTop, 0.022, 1.2], [bottom, headBottom, 0.033, 1.5], [headBottom, headTop, 0.032, 1.4],
      [headBottom, front, 0.019, 1.6],
    ];
    for (const [a, b, radius, depth] of tubes) {
      const mesh = this.tube(a, b, radius, frame);
      mesh.scale.z = depth;
      this.group.add(mesh);
    }
    for (const x of [-0.045, 0.045]) {
      this.group.add(this.tube([x, WHEEL_RADIUS, -0.42], [x / 3, 0.29, 0], 0.017, frame));
      this.group.add(this.tube([x, WHEEL_RADIUS, -0.42], [x / 3, 0.68, -0.12], 0.016, frame));
    }
    this.group.add(this.tube(seat, [0, 0.9, -0.18], 0.019, frame));
    this.group.add(this.box([0.09, 0.03, 0.27], [0, 0.92, -0.17], dark));
    this.group.add(this.tube(headTop, [0, 0.92, 0.5], 0.018, dark));
    this.group.add(this.tube([-0.21, 0.92, 0.5], [0.21, 0.92, 0.5], 0.015, dark));
    for (const x of [-0.21, 0.21]) {
      this.group.add(this.tube([x, 0.92, 0.5], [x, 0.9, 0.6], 0.018, dark));
      this.group.add(this.tube([x, 0.9, 0.6], [x, 0.79, 0.57], 0.016, dark));
      this.group.add(this.tube([x, 0.79, 0.57], [x, 0.79, 0.5], 0.016, dark));
    }
    const bottle = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.19, 10), dark);
    bottle.position.set(0, 0.52, 0.17);
    bottle.rotation.x = 0.82;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.007, 6, 28).rotateY(Math.PI / 2), metal);
    ring.position.set(0.05, 0.29, 0);
    const computer = this.box([0.075, 0.02, 0.1], [0, 0.945, 0.55], dark);
    computer.add(this.box([0.058, 0.004, 0.078], [0, 0.012, 0], screen));
    this.group.add(bottle, ring, computer);
  }

  private buildRider() {
    const { dark, jersey, white, skin, hair, lens, print } = this.materials;
    for (const side of [-1, 1]) {
      this.torso.add(this.tube([side * 0.19, 1.33, 0.19], [side * 0.225, 1.18, 0.3], 0.046, jersey));
      this.torso.add(this.tube([side * 0.225, 1.18, 0.3], [side * 0.24, 1.09, 0.37], 0.032, skin));
      this.torso.add(this.tube([side * 0.24, 1.09, 0.37], [side * 0.21, 0.94, 0.57], 0.026, skin));
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), jersey);
      shoulder.position.set(side * 0.16, 1.34, 0.2);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), dark);
      hand.position.set(side * 0.21, 0.935, 0.57);
      hand.scale.set(1, 0.8, 1.5);
      this.torso.add(shoulder);
      this.group.add(hand);
    }

    const trunk = new THREE.Group();
    trunk.position.set(0, 1.155, 0.03);
    trunk.rotation.x = LEAN;
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.48, 24), jersey);
    chest.scale.set(1.55, 1, 0.85);
    const back = new THREE.Mesh(new THREE.CylinderGeometry(0.143, 0.115, 0.34, 24, 1, true, Math.PI - 1.15, 2.3), print);
    back.position.y = 0.04;
    back.scale.set(1.57, 1, 0.9);
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.104, 0.104, 0.07, 24), dark);
    hem.position.y = -0.235;
    hem.scale.set(1.55, 1, 0.86);
    trunk.add(chest, back, hem);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), skin);
    head.position.set(0, 1.49, 0.32);
    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.062, 12, 8), hair);
    beard.position.set(0, 1.45, 0.37);
    const nape = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), hair);
    nape.position.set(0, 1.49, 0.27);
    const glasses = this.box([0.18, 0.04, 0.04], [0, 1.505, 0.405], lens);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.122, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), white);
    helmet.position.set(0, 1.515, 0.3);
    helmet.scale.set(1, 1, 1.35);
    helmet.rotation.x = 0.12;
    for (const x of [-0.045, 0, 0.045]) {
      const vent = this.box([0.016, 0.008, 0.13], [x, 0.119 - Math.abs(x) * 0.18, -0.01], dark);
      helmet.add(vent);
    }
    this.torso.add(trunk, head, beard, nape, glasses, helmet);
    this.group.add(this.torso);

    for (const side of [-1, 1]) {
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.05, 1, 10), dark);
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.034, 1, 10), skin);
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.036, 1, 10), white);
      const foot = this.box([0.09, 0.055, 0.2], [0, 0, 0], white);
      this.legs.push({ side, thigh, shin, sock, foot });
      this.group.add(thigh, shin, sock, foot);
    }
  }

  private tube(a: Point, b: Point, radius: number, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 8), material);
    this.stretch(mesh, new THREE.Vector3(...a), new THREE.Vector3(...b));
    return mesh;
  }

  private box(size: Point, at: Point, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(...at);
    return mesh;
  }

  private stretch(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
    const direction = b.clone().sub(a);
    mesh.position.copy(a).addScaledVector(direction, 0.5);
    mesh.scale.y = direction.length();
    mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
  }

  setFirstPerson(first: boolean) {
    this.torso.visible = !first;
    this.legs.forEach((leg) => (leg.thigh.visible = leg.shin.visible = leg.sock.visible = leg.foot.visible = !first));
  }

  animate(seconds: number, speed: number, cadence: number) {
    this.wheels.forEach((wheel) => (wheel.rotation.x += (speed / WHEEL_RADIUS) * seconds));
    this.crank += (cadence / 60) * Math.PI * 2 * seconds;
    for (const { side, thigh, shin, sock, foot } of this.legs) {
      const angle = this.crank + (side > 0 ? 0 : Math.PI);
      const hip = new THREE.Vector3(side * 0.1, 0.97, -0.14);
      const pedal = new THREE.Vector3(side * 0.13, 0.36 - Math.sin(angle) * 0.17, Math.cos(angle) * 0.17);
      const reach = pedal.clone().sub(hip);
      const distance = Math.min(reach.length(), THIGH + SHIN - 0.001);
      reach.normalize();
      const along = (THIGH ** 2 - SHIN ** 2 + distance ** 2) / (2 * distance);
      const bend = Math.sqrt(Math.max(THIGH ** 2 - along ** 2, 0));
      const forward = new THREE.Vector3(0, -reach.z, reach.y).normalize();
      if (forward.z < 0) forward.negate();
      const knee = hip.clone().addScaledVector(reach, along).addScaledVector(forward, bend);
      this.stretch(thigh, hip, knee);
      this.stretch(shin, knee, pedal);
      this.stretch(sock, knee.clone().lerp(pedal, 0.62), pedal);
      foot.position.copy(pedal).add(new THREE.Vector3(0, -0.02, 0.04));
    }
  }

  dispose() {
    this.group.traverse((object) => object instanceof THREE.Mesh && object.geometry.dispose());
    Object.values(this.materials).forEach((material) => material.dispose());
    this.print.dispose();
  }
}
