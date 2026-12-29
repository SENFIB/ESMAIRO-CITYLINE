import * as THREE from 'three';

/** Procedural original city: grid blocks, roads, buildings, lights, trees. All assets generated in-code (no copyrighted content). */
export interface CityLayout {
  blockSize: number;
  roadWidth: number;
  blocks: number;
  colliders: THREE.Box3[];
  roadMaterial: THREE.MeshStandardMaterial;
}

function makeBuildingTexture(base: string, win: string, lit: string): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = base; g.fillRect(0, 0, 128, 256);
  for (let y = 10; y < 246; y += 18) for (let x = 8; x < 120; x += 16) {
    g.fillStyle = Math.random() > 0.35 ? win : lit;
    g.fillRect(x, y, 10, 12);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildCity(scene: THREE.Scene): CityLayout {
  const blockSize = 46, roadWidth = 14, blocks = 5;
  const pitch = blockSize + roadWidth;
  const half = (blocks * pitch) / 2;
  const colliders: THREE.Box3[] = [];

  // Ground
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x3a4a3a, roughness: 1 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(half * 2 + 200, half * 2 + 200), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  // Roads: dark strips + center dashes
  const roadMaterial = new THREE.MeshStandardMaterial({ color: 0x1f2430, roughness: 0.9, metalness: 0.05 });
  const roadGeo = new THREE.PlaneGeometry(half * 2 + 200, roadWidth);
  const roadGeoV = new THREE.PlaneGeometry(roadWidth, half * 2 + 200);
  for (let i = -blocks; i <= blocks; i++) {
    const p = i * pitch;
    const h = new THREE.Mesh(roadGeo, roadMaterial);
    h.rotation.x = -Math.PI / 2; h.position.set(0, 0.02, p); h.receiveShadow = true; scene.add(h);
    const v = new THREE.Mesh(roadGeoV, roadMaterial);
    v.rotation.x = -Math.PI / 2; v.position.set(p, 0.02, 0); v.receiveShadow = true; scene.add(v);
  }
  // Sidewalks
  const walkMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.95 });
  const walkGeo = new THREE.BoxGeometry(blockSize, 0.25, blockSize);
  const walks = new THREE.InstancedMesh(walkGeo, walkMat, blocks * blocks);
  const dummy = new THREE.Object3D();
  let wi = 0;
  for (let bx = 0; bx < blocks; bx++) for (let bz = 0; bz < blocks; bz++) {
    const cx = -half + pitch * bx + pitch / 2;
    const cz = -half + pitch * bz + pitch / 2;
    dummy.position.set(cx, 0.12, cz); dummy.updateMatrix();
    walks.setMatrixAt(wi++, dummy.matrix);
  }
  walks.receiveShadow = true; scene.add(walks);

  // Buildings
  const palette = ['#8a8f98', '#6b7280', '#7c6a5a', '#5b6b7f', '#4b5563', '#8f7d6b'];
  const textures = palette.map((c) => makeBuildingTexture(c, '#1e293b', '#fbbf24'));
  const buildingGeo = new THREE.BoxGeometry(1, 1, 1);
  const buildings = new THREE.InstancedMesh(buildingGeo, new THREE.MeshStandardMaterial({ map: textures[0], roughness: 0.85 }), blocks * blocks * 2);
  buildings.castShadow = true; buildings.receiveShadow = true;
  let bi = 0;
  const rng = mulberry32(1337);
  for (let bx = 0; bx < blocks; bx++) for (let bz = 0; bz < blocks; bz++) {
    const cx = -half + pitch * bx + pitch / 2;
    const cz = -half + pitch * bz + pitch / 2;
    for (let k = 0; k < 2; k++) {
      const w = 14 + rng() * 8, d = 14 + rng() * 8, h = 10 + rng() * 38;
      const ox = (k === 0 ? -1 : 1) * (blockSize / 4);
      const oz = (rng() - 0.5) * 10;
      dummy.position.set(cx + ox, h / 2, cz + oz);
      dummy.scale.set(w, h, d); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
      buildings.setMatrixAt(bi, dummy.matrix);
      buildings.setColorAt(bi, new THREE.Color(palette[Math.floor(rng() * palette.length)]));
      colliders.push(new THREE.Box3(
        new THREE.Vector3(cx + ox - w / 2, 0, cz + oz - d / 2),
        new THREE.Vector3(cx + ox + w / 2, h, cz + oz + d / 2),
      ));
      bi++;
    }
  }
  buildings.count = bi;
  if (buildings.instanceColor) buildings.instanceColor.needsUpdate = true;
  scene.add(buildings);

  // Streetlights (instanced poles + emissive heads; real PointLights only near player in Environment)
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.09, 6, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.6, metalness: 0.6 });
  const lampPositions: THREE.Vector3[] = [];
  for (let i = -blocks; i <= blocks; i += 2) for (let j = -blocks; j <= blocks; j += 2) {
    lampPositions.push(new THREE.Vector3(i * pitch + roadWidth / 2 + 0.5, 3, j * pitch + 4));
  }
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
  lampPositions.forEach((p, i) => { dummy.position.copy(p); dummy.scale.set(1, 1, 1); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); poles.setMatrixAt(i, dummy.matrix); });
  poles.castShadow = true; scene.add(poles);

  // Trees (instanced cones + trunks merged visually via two instanced meshes)
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.24, 2.2, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b4636, roughness: 1 });
  const leafGeo = new THREE.ConeGeometry(1.6, 3.6, 7);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 1 });
  const treeCount = 90;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, treeCount);
  for (let i = 0; i < treeCount; i++) {
    const bx = Math.floor(rng() * blocks), bz = Math.floor(rng() * blocks);
    const cx = -half + pitch * bx + pitch / 2 + (rng() - 0.5) * (blockSize - 8);
    const cz = -half + pitch * bz + pitch / 2 + (rng() - 0.5) * (blockSize - 8);
    dummy.position.set(cx, 1.1, cz); dummy.scale.setScalar(0.8 + rng() * 0.7); dummy.rotation.set(0, rng() * Math.PI, 0); dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    dummy.position.y = 3.4 * dummy.scale.y; dummy.updateMatrix();
    leaves.setMatrixAt(i, dummy.matrix);
  }
  trunks.castShadow = true; leaves.castShadow = true;
  scene.add(trunks, leaves);

  // Parked cars (static props)
  const carBodyGeo = new THREE.BoxGeometry(1.8, 0.55, 4.2);
  const carTopGeo = new THREE.BoxGeometry(1.6, 0.5, 2.2);
  const carMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.35, metalness: 0.4 });
  const parked = new THREE.InstancedMesh(carBodyGeo, carMat, 24);
  const parkedTop = new THREE.InstancedMesh(carTopGeo, new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.2, metalness: 0.5 }), 24);
  for (let i = 0; i < 24; i++) {
    const road = Math.floor(rng() * (blocks * 2 + 1)) - blocks;
    const along = (rng() - 0.5) * half * 1.6;
    const horiz = rng() > 0.5;
    const x = horiz ? along : road * pitch + 3.2;
    const z = horiz ? road * pitch + 3.2 : along;
    dummy.position.set(x, 0.55, z); dummy.rotation.set(0, horiz ? Math.PI / 2 : 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    parked.setMatrixAt(i, dummy.matrix);
    dummy.position.y = 1.05; dummy.updateMatrix();
    parkedTop.setMatrixAt(i, dummy.matrix);
  }
  parked.castShadow = true; scene.add(parked, parkedTop);

  return { blockSize, roadWidth, blocks, colliders, roadMaterial };
}

function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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
