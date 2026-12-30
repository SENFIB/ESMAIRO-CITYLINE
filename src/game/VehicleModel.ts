import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Loads the CarConcept glTF (CC-BY 4.0, Darmstadt Graphics Group; see docs/LICENSE-CarConcept.md)
 * and rigs it for gameplay: steered front wheels, spinning wheels, an animated driver door,
 * per-side light materials, and seat / eye / door anchor points.
 *
 * Coordinate contract: `root` is the rig root in its own local frame (scaled to real metres, grounded,
 * centred on X/Z, forward = +Z). Every anchor exported here is in that local frame, so callers
 * convert with `root.localToWorld(...)`.
 */
export const VEHICLE_URL = 'assets/models/CarConcept.glb';
export const VEHICLE_LENGTH_M = 4.6;
export const DOOR_OPEN_ANGLE = 1.05; // rad (~60 deg)

export interface VehicleRig {
  root: THREE.Group;
  steerPivots: THREE.Group[];   // front wheel steer pivots (FL, FR)
  spinGroups: THREE.Group[];    // FL, FR, RL, RR spin groups
  spinAxis: 'x' | 'y' | 'z';
  wheelRadius: number;          // metres
  wheelbase: number;            // metres
  trackWidth: number;           // metres
  length: number;
  width: number;
  height: number;
  doorPivot: THREE.Group | null;
  headlightPoints: THREE.Vector3[];
  seatPoint: THREE.Vector3;     // driver seat base (root-local)
  eyePoint: THREE.Vector3;      // driver eye (root-local)
  doorApproach: THREE.Vector3;  // ground point beside the driver door (root-local)
  doorOpening: THREE.Vector3;   // point inside the door opening, hip height (root-local)
  driverSide: number;           // -1 = left (-X), +1 = right (+X)
  materials: {
    paint: THREE.MeshPhysicalMaterial[];
    rims: THREE.MeshPhysicalMaterial[];
    brakeLeft: THREE.MeshStandardMaterial[]; brakeRight: THREE.MeshStandardMaterial[];
    signalLeft: THREE.MeshStandardMaterial[]; signalRight: THREE.MeshStandardMaterial[];
    headlight: THREE.MeshStandardMaterial[];
  };
}

/** Maps a coordinate to -1 / 0 / +1 relative to a centre line. Pure helper (unit-tested). */
export function sideOf(x: number, centreX: number, eps = 0.02): number {
  if (x > centreX + eps) return 1;
  if (x < centreX - eps) return -1;
  return 0;
}

/** Picks the axle axis for a wheel node: the smallest bounding-box extent is the tyre width. Pure helper. */
export function axleAxis(size: THREE.Vector3): 'x' | 'y' | 'z' {
  if (size.x <= size.y && size.x <= size.z) return 'x';
  if (size.z <= size.x && size.z <= size.y) return 'z';
  return 'y';
}

function boxOfNodes(nodes: THREE.Object3D[]): THREE.Box3 {
  const box = new THREE.Box3();
  for (const n of nodes) box.expandByObject(n);
  return box;
}

function collectByPrefix(root: THREE.Object3D, pred: (name: string) => boolean): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  root.traverse((o) => { if (o !== root && o.name && pred(o.name)) out.push(o); });
  return out;
}

export async function loadVehicleModel(url = VEHICLE_URL): Promise<VehicleRig> {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(url).catch((err) => {
    throw new Error(`Vehicle model failed to load (${url}): ${String(err)}`);
  });
  const holder = new THREE.Group();
  holder.add(gltf.scene);
  holder.updateMatrixWorld(true);

  // Converts a world-space point (holder has no parent at this stage) into the holder's local frame.
  const toLocal = (w: THREE.Vector3) => {
    holder.updateMatrixWorld(true);
    return holder.worldToLocal(w.clone());
  };

  // 1) Orientation: the longer horizontal axis becomes the length axis; then force forward = +Z.
  let box = new THREE.Box3().setFromObject(holder);
  const size0 = box.getSize(new THREE.Vector3());
  if (size0.x > size0.z) gltf.scene.rotation.y = -Math.PI / 2; // +X -> +Z
  holder.updateMatrixWorld(true);
  const headNodes = collectByPrefix(holder, (n) => n.startsWith('BodyHeadlights'));
  if (!headNodes.length) throw new Error('Vehicle model: headlight nodes not found');
  const boxA = new THREE.Box3().setFromObject(holder);
  const midZ = (boxA.min.z + boxA.max.z) / 2;
  if (boxOfNodes(headNodes).getCenter(new THREE.Vector3()).z < midZ) gltf.scene.rotation.y += Math.PI;

  // 2) Scale to real length, ground the car, centre it on X/Z.
  holder.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(holder);
  const size1 = box.getSize(new THREE.Vector3());
  holder.scale.setScalar(VEHICLE_LENGTH_M / size1.z);
  holder.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(holder);
  const centre = box.getCenter(new THREE.Vector3());
  holder.position.set(-centre.x, -box.min.y, -centre.z);
  holder.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(holder);
  const size = box.getSize(new THREE.Vector3());

  // 3) Wheels: each wheel's mesh group gets a pivot at its hub (holder-local), a spin group inside it.
  const rigWheel = (prefix: string) => {
    const tire = holder.getObjectByName(prefix);
    if (!tire) throw new Error(`Vehicle model: wheel node "${prefix}" not found`);
    const tb = new THREE.Box3().setFromObject(tire);
    const hub = toLocal(tb.getCenter(new THREE.Vector3()));
    const tsize = tb.getSize(new THREE.Vector3());
    const axis = axleAxis(tsize);
    const others = (['x', 'y', 'z'] as const).filter((a) => a !== axis).map((a) => tsize[a]);
    const radius = Math.max(others[0], others[1]) / 2;
    const pivot = new THREE.Group();
    pivot.position.copy(hub);
    holder.add(pivot);
    const spin = new THREE.Group();
    pivot.add(spin);
    const members = collectByPrefix(holder, (n) => n.startsWith(prefix));
    for (const m of members) spin.attach(m);
    return { pivot, spin, axis, radius };
  };
  const fl = rigWheel('WheelFrontL');
  const fr = rigWheel('WheelFrontR');
  const rl = rigWheel('WheelRearL');
  const rr = rigWheel('WheelRearR');
  holder.updateMatrixWorld(true);
  const wheelRadius = (fl.radius + rl.radius) / 2;
  const frontZ = (fl.pivot.position.z + fr.pivot.position.z) / 2;
  const rearZ = (rl.pivot.position.z + rr.pivot.position.z) / 2;
  const trackWidth = Math.abs(fr.pivot.position.x - fl.pivot.position.x) * holder.scale.x;

  // 4) Driver side: the side where the steering wheel sits.
  const steering = holder.getObjectByName('InteriorSteeringWheel01') ?? holder.getObjectByName('InteriorSteeringBase');
  if (!steering) throw new Error('Vehicle model: steering wheel node not found');
  const steerCentreW = new THREE.Box3().setFromObject(steering).getCenter(new THREE.Vector3());
  const driverSide = sideOf(steerCentreW.x, 0) || 1;

  // 5) Driver door: the BodyDoor / InteriorDoor group on the driver side; hinge at its front edge.
  const leftDoorNodes = collectByPrefix(holder, (n) => n.startsWith('BodyDoorL') || n.startsWith('InteriorDoorL'));
  const rightDoorNodes = collectByPrefix(holder, (n) => n.startsWith('BodyDoorR') || n.startsWith('InteriorDoorR'));
  const leftX = leftDoorNodes.length ? boxOfNodes(leftDoorNodes).getCenter(new THREE.Vector3()).x : -1;
  const leftSide = sideOf(leftX, 0) || -1;
  const driverDoorNodes = leftSide === driverSide ? leftDoorNodes : rightDoorNodes;
  let doorPivot: THREE.Group | null = null;
  let doorCentreW = new THREE.Vector3(driverSide * size.x / 2, 0.8, frontZ);
  if (driverDoorNodes.length) {
    const db = boxOfNodes(driverDoorNodes);
    doorCentreW = db.getCenter(new THREE.Vector3());
    doorPivot = new THREE.Group();
    doorPivot.position.copy(toLocal(new THREE.Vector3(doorCentreW.x, (db.min.y + db.max.y) / 2, db.max.z)));
    holder.add(doorPivot);
    for (const n of driverDoorNodes) doorPivot.attach(n);
  }

  // 6) Cabin anchors, in car metres (origin = ground centre, forward = +Z, left = +X).
  // Measured from the GLB hierarchy (see docs/VEHICLE_MODEL.md): steering wheel centre at x=0, y~0.86, z~0.73;
  // interior floor at y~0.27; roof at y~1.35; door BodyDoorL spans x 0.98..1.18, z -0.96..0.80.
  // The steering wheel sits on the centreline, so the driver is placed on the centreline too.
  const CABIN = {
    eye: new THREE.Vector3(0, 1.12, 0.4),          // above the wheel rim, below the windscreen top, behind the dash
    seat: new THREE.Vector3(0, 0.52, 0.45),         // pelvis point on the seat cushion: pedals ~0.9 m, wheel ~0.3 m ahead
    approach: new THREE.Vector3(driverSide * 2.2, 0, -0.1), // ground point beside the driver door
    opening: new THREE.Vector3(driverSide * 1.0, 0.9, -0.1), // inside the open door frame, hip height
  };
  const seatW = CABIN.seat.clone();
  const eyeW = CABIN.eye.clone();
  const approachW = CABIN.approach.clone();
  const openingW = CABIN.opening.clone();

  // 7) Headlight anchors and per-side light material sets.
  const hb = boxOfNodes(headNodes);
  const hs = hb.getSize(new THREE.Vector3());
  const hc = hb.getCenter(new THREE.Vector3());
  const headlightPoints = [
    toLocal(new THREE.Vector3(hc.x - hs.x * 0.3, hc.y, hb.max.z)),
    toLocal(new THREE.Vector3(hc.x + hs.x * 0.3, hc.y, hb.max.z)),
  ];

  const materials: VehicleRig['materials'] = {
    paint: [], rims: [], brakeLeft: [], brakeRight: [], signalLeft: [], signalRight: [], headlight: [],
  };
  holder.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mat = o.material as THREE.Material;
    const name = mat.name;
    const side = sideOf(new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).x, 0) || 1;
    if (name.startsWith('Signallight') || name.startsWith('Brakelight') || name.startsWith('Headlight')) {
      // Clone so each light can glow independently of other meshes that share the source material.
      const m = (mat as THREE.MeshStandardMaterial).clone();
      o.material = m;
      if (name.startsWith('Signallight')) (side < 0 ? materials.signalLeft : materials.signalRight).push(m);
      else if (name.startsWith('Brakelight')) (side < 0 ? materials.brakeLeft : materials.brakeRight).push(m);
      else materials.headlight.push(m);
    } else if (name === 'Glass' || (mat instanceof THREE.MeshPhysicalMaterial && mat.transmission > 0)) {
      // Transmission forces an extra full-scene pass on every frame; use plain transparent glass instead.
      // Light neutral tint and low roughness so the cabin stays visible and the glass reflects the sky.
      const glass = mat as THREE.MeshPhysicalMaterial;
      glass.transmission = 0;
      glass.color.set(0xc8d6e0);
      glass.roughness = 0.05;
      glass.metalness = 0;
      glass.transparent = true;
      glass.opacity = 0.3;
      glass.depthWrite = false;
      glass.side = THREE.DoubleSide;
    } else if (name.startsWith('Paint')) {
      materials.paint.push(mat as THREE.MeshPhysicalMaterial);
    } else if (name.startsWith('Rim')) {
      materials.rims.push(mat as THREE.MeshPhysicalMaterial);
    }
  });

  return {
    root: holder,
    steerPivots: [fl.pivot, fr.pivot],
    spinGroups: [fl.spin, fr.spin, rl.spin, rr.spin],
    spinAxis: fl.axis,
    wheelRadius,
    wheelbase: (frontZ - rearZ) * holder.scale.z,
    trackWidth,
    length: size.z,
    width: size.x,
    height: size.y,
    doorPivot,
    headlightPoints,
    seatPoint: toLocal(seatW),
    eyePoint: toLocal(eyeW),
    doorApproach: toLocal(approachW),
    doorOpening: toLocal(openingW),
    driverSide,
    materials,
  };
}
