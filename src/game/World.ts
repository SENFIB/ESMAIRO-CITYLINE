import * as THREE from 'three';
import { BLOCKS, BoxSpec, District, districtAtWorld, mulberry32, planBlock } from './CityPlan';

/** Procedural original city: district-based block plans, roads, buildings, lights, trees. All generated in-code. */
export interface CityLayout {
  blockSize: number;
  roadWidth: number;
  blocks: number;
  pitch: number;
  half: number;
  colliders: THREE.Box3[];
  roadMaterial: THREE.MeshStandardMaterial;
  /** District at a world position, or null on roads / outside the city. */
  districtAt: (x: number, z: number) => District | null;
}

function makeWindowTexture(win: string, lit: string): THREE.CanvasTexture {
  // White wall base: per-instance colour supplies the facade tint.
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 256);
  for (let y = 10; y < 246; y += 18) for (let x = 8; x < 120; x += 16) {
    g.fillStyle = Math.random() > 0.35 ? win : lit;
    g.fillRect(x, y, 10, 12);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const SIDEWALK_COLOR: Record<District, number> = {
  downtown: 0xa3abb5, commercial: 0xb0a898, residential: 0xa9b29a, industrial: 0x8f9499, park: 0x5d8f4a, parking: 0x3c4046,
};

export function buildCity(scene: THREE.Scene): CityLayout {
  const blockSize = 46, roadWidth = 14, blocks = BLOCKS;
  const pitch = blockSize + roadWidth;
  const half = (blocks * pitch) / 2;
  const colliders: THREE.Box3[] = [];
  const rng = mulberry32(4242);
  const dummy = new THREE.Object3D();

  // Ground
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x3a4a3a, roughness: 1 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(half * 2 + 200, half * 2 + 200), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  // Roads run along the cell boundaries between blocks (see CityPlan.districtAtWorld).
  const roadMaterial = new THREE.MeshStandardMaterial({ color: 0x1f2430, roughness: 0.9, metalness: 0.05 });
  const roadGeo = new THREE.PlaneGeometry(half * 2 + 200, roadWidth);
  const roadGeoV = new THREE.PlaneGeometry(roadWidth, half * 2 + 200);
  for (let k = 0; k <= blocks; k++) {
    const p = roadLine(k, pitch, half);
    const h = new THREE.Mesh(roadGeo, roadMaterial);
    h.rotation.x = -Math.PI / 2; h.position.set(0, 0.02, p); h.receiveShadow = true; scene.add(h);
    const v = new THREE.Mesh(roadGeoV, roadMaterial);
    v.rotation.x = -Math.PI / 2; v.position.set(p, 0.02, 0); v.receiveShadow = true; scene.add(v);
  }

  // Block surfaces: sidewalks coloured by district (parks grass, parking asphalt)
  const walkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  const walks = new THREE.InstancedMesh(new THREE.BoxGeometry(blockSize, 0.25, blockSize), walkMat, blocks * blocks);
  const plans = [];
  let wi = 0;
  for (let bz = 0; bz < blocks; bz++) for (let bx = 0; bx < blocks; bx++) {
    const plan = planBlock(bx, bz, blockSize, pitch, half);
    plans.push(plan);
    dummy.position.set(plan.cx, 0.12, plan.cz); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    walks.setMatrixAt(wi, dummy.matrix);
    walks.setColorAt(wi, new THREE.Color(SIDEWALK_COLOR[plan.district]));
    wi++;
  }
  walks.receiveShadow = true; scene.add(walks);

  // Buildings: one instanced mesh for boxes, one for roofs (pyramids), with per-instance tint.
  const boxSpecs: BoxSpec[] = plans.flatMap((p) => p.boxes);
  const roofSpecs = boxSpecs.filter((b) => b.roofHeight);
  const boxes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ map: makeWindowTexture('#1e293b', '#fbbf24'), roughness: 0.85 }),
    boxSpecs.length,
  );
  boxes.castShadow = true; boxes.receiveShadow = true;
  boxSpecs.forEach((b, i) => {
    dummy.position.set(b.x, b.y, b.z); dummy.scale.set(b.w, b.h, b.d); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
    boxes.setMatrixAt(i, dummy.matrix);
    boxes.setColorAt(i, new THREE.Color(b.color));
    colliders.push(new THREE.Box3(
      new THREE.Vector3(b.x - b.w / 2, 0, b.z - b.d / 2),
      new THREE.Vector3(b.x + b.w / 2, b.h, b.z + b.d / 2),
    ));
  });
  boxes.instanceColor!.needsUpdate = true;
  scene.add(boxes);

  if (roofSpecs.length) {
    // Four-sided pyramid roof: ConeGeometry with 4 radial segments, rotated to align with the box.
    const roofGeo = new THREE.ConeGeometry(1, 1, 4, 1);
    roofGeo.rotateY(Math.PI / 4);
    const roofs = new THREE.InstancedMesh(roofGeo, new THREE.MeshStandardMaterial({ color: 0x6b3f2f, roughness: 0.8 }), roofSpecs.length);
    roofs.castShadow = true;
    roofSpecs.forEach((b, i) => {
      const rh = b.roofHeight!;
      const r = Math.hypot(b.w, b.d) / 2;
      dummy.position.set(b.x, b.h + rh / 2, b.z); dummy.scale.set(r, rh, r); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
      roofs.setMatrixAt(i, dummy.matrix);
    });
    scene.add(roofs);
  }

  // Streetlights along the main roads
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.09, 6, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.6, metalness: 0.6 });
  const lampPositions: THREE.Vector3[] = [];
  for (let i = 0; i <= blocks; i += 2) for (let j = 0; j <= blocks; j += 2) {
    lampPositions.push(new THREE.Vector3(roadLine(i, pitch, half) + roadWidth / 2 + 0.5, 3, roadLine(j, pitch, half) + 4));
  }
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
  lampPositions.forEach((p, i) => { dummy.position.copy(p); dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); poles.setMatrixAt(i, dummy.matrix); });
  poles.castShadow = true; scene.add(poles);

  // Trees: from block plans (parks, residential) plus scattered street trees
  const treePositions = plans.flatMap((p) => p.trees);
  for (let i = 0; i < 30; i++) {
    const bx = Math.floor(rng() * blocks), bz = Math.floor(rng() * blocks);
    treePositions.push({
      x: -half + pitch * bx + pitch / 2 + (rng() - 0.5) * 36,
      z: -half + pitch * bz + pitch / 2 + (rng() - 0.5) * 36,
    });
  }
  const treeCount = treePositions.length;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.24, 2.2, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b4636, roughness: 1 });
  const leafGeo = new THREE.ConeGeometry(1.6, 3.6, 7);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 1 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, treeCount);
  treePositions.forEach((t, i) => {
    const s = 0.8 + rng() * 0.7;
    dummy.position.set(t.x, 1.1, t.z); dummy.scale.setScalar(s); dummy.rotation.set(0, rng() * Math.PI, 0); dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.y = 3.4 * s; dummy.updateMatrix();
    leaves.setMatrixAt(i, dummy.matrix);
    // Trunk collider so the player cannot walk through trees
    colliders.push(new THREE.Box3(new THREE.Vector3(t.x - 0.3, 0, t.z - 0.3), new THREE.Vector3(t.x + 0.3, 2.2, t.z + 0.3)));
  });
  trunks.castShadow = true; leaves.castShadow = true;
  scene.add(trunks, leaves);

  // Parking stall markings (thin white lines)
  const stallPositions = plans.flatMap((p) => p.stalls);
  if (stallPositions.length) {
    const lineGeo = new THREE.BoxGeometry(0.12, 0.02, 2.6);
    const lines = new THREE.InstancedMesh(lineGeo, new THREE.MeshStandardMaterial({ color: 0xe5e7eb, roughness: 0.7 }), stallPositions.length * 2);
    let li = 0;
    for (const s of stallPositions) {
      for (const dx of [-1.6, 1.6]) {
        dummy.position.set(s.x + dx, 0.26, s.z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        lines.setMatrixAt(li++, dummy.matrix);
      }
    }
    scene.add(lines);
  }

  // Parked cars (static props, kept clear of the road centre)
  const carBodyGeo = new THREE.BoxGeometry(1.8, 0.55, 4.2);
  const carTopGeo = new THREE.BoxGeometry(1.6, 0.5, 2.2);
  const carMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.35, metalness: 0.4 });
  const parked = new THREE.InstancedMesh(carBodyGeo, carMat, 24);
  const parkedTop = new THREE.InstancedMesh(carTopGeo, new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.2, metalness: 0.5 }), 24);
  for (let i = 0; i < 24; i++) {
    const road = roadLine(Math.floor(rng() * (blocks + 1)), pitch, half);
    const along = (rng() - 0.5) * half * 1.6;
    const horiz = rng() > 0.5;
    const x = horiz ? along : road + 3.2;
    const z = horiz ? road + 3.2 : along;
    dummy.position.set(x, 0.55, z); dummy.rotation.set(0, horiz ? Math.PI / 2 : 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    parked.setMatrixAt(i, dummy.matrix);
    dummy.position.y = 1.05; dummy.updateMatrix();
    parkedTop.setMatrixAt(i, dummy.matrix);
  }
  parked.castShadow = true; scene.add(parked, parkedTop);

  return {
    blockSize, roadWidth, blocks, pitch, half, colliders, roadMaterial,
    districtAt: (x, z) => districtAtWorld(x, z, blockSize, pitch, half),
  };
}

/** World coordinate of road line k (0..blocks). Roads sit on block-cell boundaries. */
export function roadLine(k: number, pitch: number, half: number): number {
  return -half + k * pitch;
}

export function collideCircle(pos: THREE.Vector3, radius: number, colliders: THREE.Box3[]) {
  for (const b of colliders) {
    const cx = Math.max(b.min.x, Math.min(pos.x, b.max.x));
    const cz = Math.max(b.min.z, Math.min(pos.z, b.max.z));
    const dx = pos.x - cx, dz = pos.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < radius * radius) {
      if (d2 < 1e-6) { pos.x = b.min.x - radius; continue; }
      const d = Math.sqrt(d2);
      pos.x = cx + (dx / d) * radius;
      pos.z = cz + (dz / d) * radius;
    }
  }
}
