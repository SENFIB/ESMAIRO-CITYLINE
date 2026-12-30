import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { CameraRig, MIN_CAMERA_Y, chaseTargetYaw, easeYawToward, CAMERA_PROFILES } from '../src/game/CameraRig';

const aabb = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) =>
  new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));

/** A car-sized box (4.6 m long along its forward axis, 2.9 m wide, 1.4 m high) centred at (x, z) with heading h. */
function carBox(x: number, z: number, h: number): THREE.Box3 {
  const m = new THREE.Matrix4().makeRotationY(h).setPosition(x, 0, z);
  const b = aabb(-1.45, 0, -2.3, 1.45, 1.38, 2.3);
  return b.applyMatrix4(m);
}

/** Camera at the drive profile, pointed by `rig` at the car; returns camera and the car-centre NDC. */
function chaseFrame(carX: number, carZ: number, heading: number, pitch: number, colliders: THREE.Box3[] = []) {
  const rig = new CameraRig();
  rig.pitch = pitch;
  rig.yaw = chaseTargetYaw(heading);
  rig.currentDistance = CAMERA_PROFILES.drive.distance;
  const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 1000);
  for (let i = 0; i < 60; i++) rig.update(1 / 60, new THREE.Vector3(carX, 0, carZ), 'drive', colliders, cam);
  const centre = carBox(carX, carZ, heading).getCenter(new THREE.Vector3());
  const ndc = centre.clone().project(cam);
  return { rig, cam, ndc };
}

describe('chase camera: ground clearance', () => {
  it('never drops below the ground even with the pitch pushed fully down', () => {
    const rig = new CameraRig();
    rig.pitch = -0.25; // mouse look limit
    rig.currentDistance = CAMERA_PROFILES.drive.distance;
    const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 1000);
    rig.update(1 / 60, new THREE.Vector3(0, 0, 0), 'drive', [], cam);
    expect(cam.position.y).toBeGreaterThanOrEqual(MIN_CAMERA_Y - 1e-6);
    expect(rig.lastPitchUsed).toBeGreaterThan(-0.25); // pitch was raised to satisfy the rule
  });

  it('leaves a normal pitch unchanged', () => {
    const rig = new CameraRig();
    rig.pitch = 0.3;
    const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 1000);
    rig.update(1 / 60, new THREE.Vector3(0, 0, 0), 'drive', [], cam);
    expect(rig.lastPitchUsed).toBeCloseTo(0.3, 5);
  });
});

describe('chase camera: pitch range', () => {
  it('keeps a chase look-down limit so the camera is not near ground level', () => {
    const rig = new CameraRig();
    rig.pitch = -0.25;
    rig.currentDistance = CAMERA_PROFILES.drive.distance;
    const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 1000);
    rig.update(1 / 60, new THREE.Vector3(0, 0, 0), 'drive', [], cam);
    expect(rig.lastPitchUsed).toBeGreaterThanOrEqual(CAMERA_PROFILES.drive.minPitch! - 1e-9);
    expect(cam.position.y).toBeGreaterThan(1.0);
  });
});

describe('chase camera: vehicle stays in frame', () => {
  for (const [name, heading] of [
    ['stationary, heading 0', 0],
    ['straight, heading 0.4', 0.4],
    ['turning, heading 1.2', 1.2],
    ['sharp turn, heading -2.2', -2.2],
    ['heading pi/2', Math.PI / 2],
  ] as const) {
    it(`keeps the car centre inside the view (${name})`, () => {
      const { ndc } = chaseFrame(-4.5, -20, heading, 0.22);
      expect(Math.abs(ndc.x)).toBeLessThan(0.6);
      expect(ndc.y).toBeGreaterThan(-0.7);
      expect(ndc.y).toBeLessThan(0.3);
      expect(ndc.z).toBeLessThan(1); // in front of the camera
    });
  }

  it('keeps the camera outside the car body', () => {
    const { cam } = chaseFrame(-4.5, -20, 0.7, 0.22, []);
    const body = carBox(-4.5, -20, 0.7);
    expect(body.containsPoint(cam.position)).toBe(false);
  });

  it('pulls in before a wall rather than passing through it', () => {
    const wall = aabb(-30, 0, -24, 30, 6, -22); // wall behind the car, at z=-22
    const { rig, cam } = chaseFrame(-4.5, -20, 0, 0.22, [wall]);
    expect(rig.obstructed).toBe(true);
    expect(wall.containsPoint(cam.position)).toBe(false);
    expect(cam.position.z).toBeGreaterThan(-22);
  });

  it('does not jitter while pinned against a wall (stable distance across frames)', () => {
    const wall = aabb(-30, 0, -24, 30, 6, -22);
    const rig = new CameraRig();
    rig.pitch = 0.22; rig.yaw = chaseTargetYaw(0); rig.currentDistance = CAMERA_PROFILES.drive.distance;
    const cam = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 1000);
    const zs: number[] = [];
    for (let i = 0; i < 120; i++) {
      rig.update(1 / 60, new THREE.Vector3(-4.5, 0, -20), 'drive', [wall], cam);
      if (i >= 60) zs.push(cam.position.z);
    }
    const spread = Math.max(...zs) - Math.min(...zs);
    expect(spread).toBeLessThan(0.02);
    expect(wall.containsPoint(cam.position)).toBe(false);
  });
});

describe('chase yaw follow', () => {
  it('chase target points the camera behind the car', () => {
    // forward of a car at heading h is (sin h, cos h); the camera sits at pivot + (sin yaw, cos yaw) * d
    for (const h of [0, 0.9, -2.0, 3.0]) {
      const yaw = chaseTargetYaw(h);
      expect(Math.sin(yaw)).toBeCloseTo(-Math.sin(h), 6);
      expect(Math.cos(yaw)).toBeCloseTo(-Math.cos(h), 6);
    }
  });

  it('is frame-rate independent: 60 steps of 1/60 s equals 120 steps of 1/120 s', () => {
    const a = (() => { let y = 0; for (let i = 0; i < 60; i++) y = easeYawToward(y, 1, 1 / 60, 1.2, false); return y; })();
    const b = (() => { let y = 0; for (let i = 0; i < 120; i++) y = easeYawToward(y, 1, 1 / 120, 1.2, false); return y; })();
    expect(a).toBeCloseTo(b, 3);
  });

  it('follows the shortest arc across the -pi/pi seam', () => {
    const y = easeYawToward(3.1, -3.1, 1, 10, false);
    expect(Math.abs(y - 3.1)).toBeLessThan(Math.abs(y + 3.1));
  });

  it('does not fight active mouse look', () => {
    expect(easeYawToward(0.5, 2, 0.1, 1.2, true)).toBe(0.5);
  });

  it('a reverse (heading unchanged) keeps the yaw still', () => {
    const y0 = chaseTargetYaw(0.3);
    expect(easeYawToward(y0, chaseTargetYaw(0.3), 0.5, 1.2, false)).toBeCloseTo(y0, 9);
  });
});
