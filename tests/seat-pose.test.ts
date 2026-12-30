import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { solveTwoBone, Chain } from '../src/game/SeatPose';

/** Builds upper -> mid -> end with the given bone lengths, hanging straight down from the origin. */
function makeChain(L1: number, L2: number): { root: THREE.Group; chain: Chain } {
  const root = new THREE.Group();
  const upper = new THREE.Object3D(); root.add(upper);
  const mid = new THREE.Object3D(); mid.position.set(0, -L1, 0); upper.add(mid);
  const end = new THREE.Object3D(); end.position.set(0, -L2, 0); mid.add(end);
  root.updateMatrixWorld(true);
  return { root, chain: { upper, mid, end } };
}

describe('two-bone IK (seated legs and arms)', () => {
  it('reaches a reachable target exactly', () => {
    const { root, chain } = makeChain(0.44, 0.43);
    const target = new THREE.Vector3(0.2, -0.6, 0.2);
    solveTwoBone(chain, target, new THREE.Vector3(0, -0.3, 1), 1);
    root.updateMatrixWorld(true);
    const end = chain.end.getWorldPosition(new THREE.Vector3());
    expect(end.distanceTo(target)).toBeLessThan(1e-3);
  });

  it('bends the knee toward the pole (forward)', () => {
    const { root, chain } = makeChain(0.44, 0.43);
    solveTwoBone(chain, new THREE.Vector3(0, -0.6, 0.1), new THREE.Vector3(0, -0.3, 1), 1);
    root.updateMatrixWorld(true);
    const knee = chain.mid.getWorldPosition(new THREE.Vector3());
    expect(knee.z).toBeGreaterThan(0.02); // knee is in front of the hip, not behind
  });

  it('clamps an unreachable target to full extension along its direction', () => {
    const { root, chain } = makeChain(0.44, 0.43);
    solveTwoBone(chain, new THREE.Vector3(0, -3, 0), new THREE.Vector3(0, -0.3, 1), 1);
    root.updateMatrixWorld(true);
    const end = chain.end.getWorldPosition(new THREE.Vector3());
    expect(Math.abs(end.length() - (0.44 + 0.43))).toBeLessThan(1e-3);
    expect(end.y).toBeLessThan(-0.8);
  });

  it('weight 0 leaves the animated pose untouched', () => {
    const { root, chain } = makeChain(0.44, 0.43);
    const before = chain.upper.quaternion.clone();
    solveTwoBone(chain, new THREE.Vector3(0.3, -0.5, 0.3), new THREE.Vector3(0, -0.3, 1), 0);
    expect(chain.upper.quaternion.angleTo(before)).toBeLessThan(1e-6);
    root.updateMatrixWorld(true);
  });
});
