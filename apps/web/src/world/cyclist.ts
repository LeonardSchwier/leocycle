import * as THREE from "three";

const WHEEL_RADIUS = 0.34;
const THIGH = 0.45;
const SHIN = 0.45;
const UP = new THREE.Vector3(0, 1, 0);

type Point = [number, number, number];

export class Cyclist {
  readonly group = new THREE.Group();
  private wheels: THREE.Group[] = [];
  private torso = new THREE.Group();
  private legs: { side: number; thigh: THREE.Mesh; shin: THREE.Mesh; foot: THREE.Mesh }[] = [];
  private crank = 0;
  private materials = {
    frame: new THREE.MeshStandardMaterial({ color: 0xf66f2c, roughness: 0.35, metalness: 0.35 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.7 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.3, metalness: 0.8 }),
    jersey: new THREE.MeshStandardMaterial({ color: 0x1d5fa8, roughness: 0.8 }),
    skin: new THREE.MeshStandardMaterial({ color: 0xc98f6b, roughness: 0.8 }),
    screen: new THREE.MeshBasicMaterial({ color: 0x59d7a0 }),
  };

  constructor() {
    const { frame, dark, metal, jersey, skin, screen } = this.materials;
    for (const z of [-0.42, 0.58]) {
      const wheel = new THREE.Group();
      wheel.position.set(0, WHEEL_RADIUS, z);
      wheel.add(new THREE.Mesh(new THREE.TorusGeometry(WHEEL_RADIUS - 0.02, 0.022, 8, 36).rotateY(Math.PI / 2), dark));
      wheel.add(new THREE.Mesh(new THREE.TorusGeometry(WHEEL_RADIUS - 0.05, 0.008, 6, 36).rotateY(Math.PI / 2), metal));
      for (let i = 0; i < 8; i++) {
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, (WHEEL_RADIUS - 0.05) * 2, 4), metal);
        spoke.rotation.x = (i / 8) * Math.PI;
        wheel.add(spoke);
      }
      this.wheels.push(wheel);
      this.group.add(wheel);
    }
    const bottom: Point = [0, 0.29, 0];
    const seat: Point = [0, 0.8, -0.15];
    const headTop: Point = [0, 0.84, 0.4];
    const headBottom: Point = [0, 0.7, 0.45];
    const rear: Point = [0, WHEEL_RADIUS, -0.42];
    const front: Point = [0, WHEEL_RADIUS, 0.58];
    const tubes: [Point, Point, number][] = [
      [bottom, seat, 0.022], [seat, headTop, 0.02], [bottom, headBottom, 0.027], [headBottom, headTop, 0.026],
      [rear, bottom, 0.013], [rear, seat, 0.012], [headBottom, front, 0.017],
    ];
    for (const [a, b, radius] of tubes) this.group.add(this.tube(a, b, radius, frame));
    this.group.add(this.tube(seat, [0, 0.9, -0.18], 0.014, dark));
    this.group.add(this.box([0.09, 0.035, 0.26], [0, 0.92, -0.17], dark));
    this.group.add(this.tube(headTop, [0, 0.92, 0.5], 0.016, dark));
    this.group.add(this.tube([-0.21, 0.92, 0.5], [0.21, 0.92, 0.5], 0.014, dark));
    for (const x of [-0.21, 0.21]) {
      this.group.add(this.tube([x, 0.92, 0.5], [x, 0.9, 0.6], 0.016, dark));
      this.group.add(this.tube([x, 0.9, 0.6], [x, 0.79, 0.57], 0.014, dark));
      this.group.add(this.tube([x, 0.79, 0.57], [x, 0.79, 0.5], 0.014, dark));
      const arm = x < 0 ? -1 : 1;
      this.torso.add(this.tube([arm * 0.18, 1.34, 0.2], [arm * 0.23, 1.1, 0.36], 0.036, jersey));
      this.torso.add(this.tube([arm * 0.23, 1.1, 0.36], [x, 0.93, 0.58], 0.028, skin));
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), dark);
      hand.position.set(x, 0.935, 0.57);
      hand.scale.set(1, 0.8, 1.5);
      this.group.add(hand);
    }
    const computer = this.box([0.075, 0.02, 0.1], [0, 0.945, 0.55], dark);
    computer.add(this.box([0.058, 0.004, 0.078], [0, 0.012, 0], screen));
    this.group.add(computer);

    this.torso.add(this.tube([0, 0.97, -0.14], [0, 1.34, 0.2], 0.12, jersey));
    this.torso.add(this.box([0.4, 0.1, 0.14], [0, 1.34, 0.2], jersey));
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), skin);
    head.position.set(0, 1.5, 0.31);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), frame);
    helmet.position.set(0, 1.52, 0.3);
    helmet.scale.set(1, 0.9, 1.25);
    this.torso.add(head, helmet);
    this.group.add(this.torso);

    for (const side of [-1, 1]) {
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.05, 1, 8), dark);
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.03, 1, 8), skin);
      const foot = this.box([0.09, 0.05, 0.2], [0, 0, 0], metal);
      this.legs.push({ side, thigh, shin, foot });
      this.group.add(thigh, shin, foot);
    }
    this.group.traverse((object) => (object.castShadow = true));
    this.animate(0, 0, 0);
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
    this.legs.forEach((leg) => (leg.thigh.visible = leg.shin.visible = leg.foot.visible = !first));
  }

  animate(seconds: number, speed: number, cadence: number) {
    this.wheels.forEach((wheel) => (wheel.rotation.x += (speed / WHEEL_RADIUS) * seconds));
    this.crank += (cadence / 60) * Math.PI * 2 * seconds;
    for (const { side, thigh, shin, foot } of this.legs) {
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
      foot.position.copy(pedal).add(new THREE.Vector3(0, -0.02, 0.04));
    }
  }

  dispose() {
    this.group.traverse((object) => object instanceof THREE.Mesh && object.geometry.dispose());
    Object.values(this.materials).forEach((material) => material.dispose());
  }
}
