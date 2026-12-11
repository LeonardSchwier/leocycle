import * as THREE from "three";

export interface Section {
  at: [number, number, number];
  rx: number;
  ry: number;
}

const X = new THREE.Vector3(1, 0, 0);

export function loft(sections: Section[], segments = 20, steps = 4): THREE.BufferGeometry {
  const centres = new THREE.CatmullRomCurve3(sections.map((s) => new THREE.Vector3(...s.at)), false, "catmullrom", 0.4);
  const rows = (sections.length - 1) * steps;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  const front = new THREE.Vector3();
  for (let row = 0; row <= rows; row++) {
    const v = row / rows;
    const along = Math.min(Math.floor(row / steps), sections.length - 2);
    const t = row / steps - along;
    const [a, b] = [sections[along], sections[along + 1]];
    const centre = centres.getPoint(v);
    centres.getTangent(v, tangent);
    front.crossVectors(X, tangent).normalize();
    side.crossVectors(tangent, front).normalize();
    const rx = a.rx + (b.rx - a.rx) * t;
    const ry = a.ry + (b.ry - a.ry) * t;
    for (let i = 0; i <= segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const point = centre.clone().addScaledVector(side, Math.sin(angle) * rx).addScaledVector(front, Math.cos(angle) * ry);
      positions.push(point.x, point.y, point.z);
      uvs.push(i / segments, v);
    }
  }
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i < segments; i++) {
      const a = row * (segments + 1) + i;
      const b = a + segments + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute("normal");
  const joined = new THREE.Vector3();
  for (let row = 0; row <= rows; row++) {
    const first = row * (segments + 1);
    const last = first + segments;
    joined.fromBufferAttribute(normals, first).add(new THREE.Vector3().fromBufferAttribute(normals, last)).normalize();
    normals.setXYZ(first, joined.x, joined.y, joined.z);
    normals.setXYZ(last, joined.x, joined.y, joined.z);
  }
  return geometry;
}

export function limb(profile: [number, number][], colourAt: (share: number) => number, segments = 14): THREE.BufferGeometry {
  const points = profile.map(([radius, share]) => new THREE.Vector2(radius, share - 0.5));
  const curve = new THREE.SplineCurve(points).getPoints(28);
  const closed = [new THREE.Vector2(0, -0.5), ...curve, new THREE.Vector2(0, 0.5)];
  const geometry = new THREE.LatheGeometry(closed, segments);
  const positions = geometry.getAttribute("position");
  const colours = new Float32Array(positions.count * 3);
  const colour = new THREE.Color();
  for (let i = 0; i < positions.count; i++) colour.setHex(colourAt(positions.getY(i) + 0.5)).toArray(colours, i * 3);
  geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  return geometry;
}
