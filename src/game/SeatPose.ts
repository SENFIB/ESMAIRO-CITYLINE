import * as THREE from 'three';

/**
 * Procedural seated pose for the Xbot rig (no sitting clip exists in the asset).
 * Legs and arms use analytic two-bone IK in world space; the pelvis is placed on the seat point.
 * Bones are the Mixamo names used by Xbot.glb (see docs/ASSETS.md).
 */
export interface SeatTargets {
  hip: THREE.Vector3;       // world: pelvis point on the seat cushion
  rightFoot: THREE.Vector3; // world: ankle target on the accelerator
  leftFoot: THREE.Vector3;  // world: ankle target on the brake
  rightHand: THREE.Vector3; // world: right hand on the steering rim
  leftHand: THREE.Vector3;  // world: left hand on the steering rim
  rightKneePole: THREE.Vector3; // world: point the knee bends toward
  leftKneePole: THREE.Vector3;
  rightElbowPole: THREE.Vector3;
  leftElbowPole: THREE.Vector3;
}

export interface Chain { upper: THREE.Object3D; mid: THREE.Object3D; end: THREE.Object3D; }

const REQUIRED = [
  'mixamorigHips', 'mixamorigHead',
  'mixamorigLeftUpLeg', 'mixamorigLeftLeg', 'mixamorigLeftFoot',
  'mixamorigRightUpLeg', 'mixamorigRightLeg', 'mixamorigRightFoot',
  'mixamorigLeftArm', 'mixamorigLeftForeArm', 'mixamorigLeftHand',
  'mixamorigRightArm', 'mixamorigRightForeArm', 'mixamorigRightHand',
];

/** Rotates `bone` so that the direction from it to `child` points at `targetW` (world space). */
export function aimBone(bone: THREE.Object3D, child: THREE.Object3D, targetW: THREE.Vector3) {
  bone.updateWorldMatrix(true, false);
  child.updateWorldMatrix(true, false);
  const bp = bone.getWorldPosition(new THREE.Vector3());
  const cp = child.getWorldPosition(new THREE.Vector3());
  const cur = cp.sub(bp);
  const want = targetW.clone().sub(bp);
  if (cur.lengthSq() < 1e-12 || want.lengthSq() < 1e-12) return;
  const dq = new THREE.Quaternion().setFromUnitVectors(cur.normalize(), want.normalize());
  const worldQ = bone.getWorldQuaternion(new THREE.Quaternion());
  const newWorldQ = dq.multiply(worldQ);
  const parentQ = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(parentQ.invert().multiply(newWorldQ));
  bone.updateMatrixWorld(true);
}

/** Analytic two-bone IK: bends the chain so `end` reaches `targetW` (clamped to reach), knee/elbow toward `poleW`. */
export function solveTwoBone(chain: Chain, targetW: THREE.Vector3, poleW: THREE.Vector3, weight = 1) {
  chain.upper.updateWorldMatrix(true, false);
  const A = chain.upper.getWorldPosition(new THREE.Vector3());
  const B = chain.mid.getWorldPosition(new THREE.Vector3());
  const C = chain.end.getWorldPosition(new THREE.Vector3());
  const L1 = A.distanceTo(B), L2 = B.distanceTo(C);
  const origUpper = chain.upper.quaternion.clone();
  const origMid = chain.mid.quaternion.clone();

  const toT = targetW.clone().sub(A);
  const reach = THREE.MathUtils.clamp(toT.length(), Math.abs(L1 - L2) + 1e-4, L1 + L2 - 1e-4);
  const dir = toT.lengthSq() > 1e-12 ? toT.clone().normalize() : new THREE.Vector3(0, -1, 0);
  const cosA = THREE.MathUtils.clamp((L1 * L1 + reach * reach - L2 * L2) / (2 * L1 * reach), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  const perp = poleW.clone().sub(A);
  perp.sub(dir.clone().multiplyScalar(perp.dot(dir)));
  if (perp.lengthSq() < 1e-10) perp.set(0, 0, 1).sub(dir.clone().multiplyScalar(dir.z));
  perp.normalize();
  const knee = A.clone().addScaledVector(dir, L1 * cosA).addScaledVector(perp, L1 * sinA);
  const reachPoint = A.clone().addScaledVector(dir, reach);

  aimBone(chain.upper, chain.mid, knee);
  aimBone(chain.mid, chain.end, reachPoint);

  // Blend between the animated pose and the solved pose.
  chain.upper.quaternion.slerp(origUpper, 1 - weight);
  chain.mid.quaternion.slerp(origMid, 1 - weight);
  chain.upper.updateMatrixWorld(true);
}

export class SeatPose {
  private readonly hips: THREE.Object3D;
  private readonly head: THREE.Object3D;
  private readonly legR: Chain;
  private readonly legL: Chain;
  private readonly armR: Chain;
  private readonly armL: Chain;

  constructor(root: THREE.Object3D) {
    const byName = new Map<string, THREE.Object3D>();
    root.traverse((o) => { if (o.name) byName.set(o.name, o); });
    for (const n of REQUIRED) if (!byName.has(n)) throw new Error(`Seat pose: bone "${n}" not found`);
    const g = (n: string) => byName.get(n)!;
    this.hips = g('mixamorigHips');
    this.head = g('mixamorigHead');
    this.legR = { upper: g('mixamorigRightUpLeg'), mid: g('mixamorigRightLeg'), end: g('mixamorigRightFoot') };
    this.legL = { upper: g('mixamorigLeftUpLeg'), mid: g('mixamorigLeftLeg'), end: g('mixamorigLeftFoot') };
    this.armR = { upper: g('mixamorigRightArm'), mid: g('mixamorigRightForeArm'), end: g('mixamorigRightHand') };
    this.armL = { upper: g('mixamorigLeftArm'), mid: g('mixamorigLeftForeArm'), end: g('mixamorigLeftHand') };
  }

  /** World-space position of the pelvis bone (used to place the body on the seat). */
  hipWorld(): THREE.Vector3 {
    this.hips.updateWorldMatrix(true, false);
    return this.hips.getWorldPosition(new THREE.Vector3());
  }

  /** Hides or shows the head (used in the cockpit view so the eye is not inside the skull). */
  setHeadHidden(hidden: boolean) {
    this.head.scale.setScalar(hidden ? 0.0001 : 1);
  }

  /**
   * Applies the seated pose. Call after the animation mixer has updated the rig and the body has been
   * moved so the pelvis is at targets.hip (the caller does this via hipWorld()).
   * weight 0 = animated pose, 1 = fully seated.
   */
  apply(t: SeatTargets, weight: number) {
    const w = THREE.MathUtils.clamp(weight, 0, 1);
    if (w <= 0) return;
    this.hips.parent!.updateMatrixWorld(true);
    solveTwoBone(this.legR, t.rightFoot, t.rightKneePole, w);
    solveTwoBone(this.legL, t.leftFoot, t.leftKneePole, w);
    solveTwoBone(this.armR, t.rightHand, t.rightElbowPole, w);
    solveTwoBone(this.armL, t.leftHand, t.leftElbowPole, w);
  }
}
