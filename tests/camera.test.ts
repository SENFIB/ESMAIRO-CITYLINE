import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { segmentAABBHit, CameraRig, CAMERA_PROFILES } from '../src/game/CameraRig';

const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) =>
  new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));

describe('segmentAABBHit', () => {
  it('returns entry parameter when the segment crosses a box', () => {
    const t = segmentAABBHit(new THREE.Vector3(0, 1, 0), new THREE.Vector3(10, 1, 0), box(4, 0, -1, 6, 3, 1));
    expect(t).toBeCloseTo(0.4, 5);
  });
  it('returns null when the segment misses', () => {
    expect(segmentAABBHit(new THREE.Vector3(0, 1, 0), new THREE.Vector3(10, 1, 0), box(4, 0, 2, 6, 3, 4))).toBeNull();
  });
  it('returns null when the segment stops short of the box', () => {
    expect(segmentAABBHit(new THREE.Vector3(0, 1, 0), new THREE.Vector3(3, 1, 0), box(4, 0, -1, 6, 3, 1))).toBeNull();
  });
  it('handles axis-parallel segments on the box boundary', () => {
    expect(segmentAABBHit(new THREE.Vector3(5, 1, -5), new THREE.Vector3(5, 1, 5), box(4, 0, -1, 6, 3, 1))).not.toBeNull();
  });
});

describe('CameraRig', () => {
  it('rotates directly from mouse movement with no button state (yaw changes with dx)', () => {
    const rig = new CameraRig();
    const y0 = rig.yaw;
    rig.applyMouse(100, 0);
    expect(rig.yaw).not.toBeCloseTo(y0, 3);
  });

  it('sensitivity scales the rotation', () => {
    const a = new CameraRig(); const b = new CameraRig();
    b.settings.sensitivity = 2;
    a.applyMouse(50, 0); b.applyMouse(50, 0);
    expect(Math.abs(b.yaw - Math.PI)).toBeCloseTo(2 * Math.abs(a.yaw - Math.PI), 6);
  });

  it('invertY flips vertical direction', () => {
    const a = new CameraRig(); const b = new CameraRig();
    b.settings.invertY = true;
    a.applyMouse(0, 40); b.applyMouse(0, 40);
    expect(a.pitch).toBeGreaterThan(0.22);
    expect(b.pitch).toBeLessThan(0.22);
  });

  it('pitch is clamped', () => {
    const rig = new CameraRig();
    rig.applyMouse(0, 1e6);
    expect(rig.pitch).toBeLessThanOrEqual(1.2);
    rig.applyMouse(0, -1e7);
    expect(rig.pitch).toBeGreaterThanOrEqual(-0.25);
  });

  it('pulls the camera in front of a wall and never places it inside the box', () => {
    const rig = new CameraRig();
    rig.yaw = 0; // camera sits on +Z side looking toward -Z... pivot is at feet; camera offset along +Z
    rig.pitch = 0;
    rig.currentDistance = CAMERA_PROFILES.walk.distance;
    const wall = box(-50, 0, 2, 50, 20, 4); // wall between player (z=0) and desired camera (z~4.2)
    const cam = new THREE.PerspectiveCamera(58, 1, 0.1, 100);
    rig.update(1 / 60, new THREE.Vector3(0, 0, 0), 'walk', [wall], cam);
    expect(rig.obstructed).toBe(true);
    expect(cam.position.z).toBeLessThan(2);
    expect(cam.position.z).toBeGreaterThan(0);
  });

  it('keeps full distance when nothing is in the way', () => {
    const rig = new CameraRig();
    rig.currentDistance = CAMERA_PROFILES.walk.distance;
    const cam = new THREE.PerspectiveCamera(58, 1, 0.1, 100);
    rig.update(1 / 60, new THREE.Vector3(0, 0, 0), 'walk', [], cam);
    expect(rig.obstructed).toBe(false);
    expect(rig.currentDistance).toBeCloseTo(CAMERA_PROFILES.walk.distance, 2);
  });
});
