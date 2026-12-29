import * as THREE from 'three';

export type CameraMode = 'walk' | 'run' | 'drive';

export interface CameraProfile {
  distance: number; // metres behind pivot
  height: number;   // pivot height above feet
  shoulder: number; // lateral over-the-shoulder offset (right side)
  fov: number;
  pullIn: number;   // how fast the camera moves toward the player on obstruction (1/s)
  pushOut: number;  // how fast it returns to full distance (1/s)
}

export const CAMERA_PROFILES: Record<CameraMode, CameraProfile> = {
  walk: { distance: 4.2, height: 1.55, shoulder: 0.55, fov: 58, pullIn: 30, pushOut: 3.5 },
  run: { distance: 5.2, height: 1.6, shoulder: 0.6, fov: 64, pullIn: 30, pushOut: 3 },
  drive: { distance: 8.5, height: 1.3, shoulder: 0, fov: 62, pullIn: 25, pushOut: 2.5 },
};

export interface CameraSettings {
  sensitivity: number; // multiplier, 0.2 .. 3
  invertY: boolean;
}

/**
 * Returns the parametric entry point t in [0,1] where segment a->b first enters the box,
 * or null when the segment does not touch the box. Pure math, unit-tested.
 */
export function segmentAABBHit(a: THREE.Vector3, b: THREE.Vector3, box: THREE.Box3): number | null {
  let tmin = 0;
  let tmax = 1;
  const ax = [a.x, a.y, a.z], bx = [b.x, b.y, b.z];
  const lo = [box.min.x, box.min.y, box.min.z], hi = [box.max.x, box.max.y, box.max.z];
  for (let i = 0; i < 3; i++) {
    const d = bx[i] - ax[i];
    if (Math.abs(d) < 1e-9) {
      if (ax[i] < lo[i] || ax[i] > hi[i]) return null;
      continue;
    }
    let t1 = (lo[i] - ax[i]) / d;
    let t2 = (hi[i] - ax[i]) / d;
    if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}

const MIN_DISTANCE = 0.6;
const WALL_MARGIN = 0.3;

/**
 * Third-person camera rig: direct mouse-driven orbit, over-the-shoulder pivot,
 * per-mode profiles, smooth transitions and obstruction avoidance against building boxes.
 */
export class CameraRig {
  yaw = Math.PI;
  pitch = 0.22;
  settings: CameraSettings = { sensitivity: 1, invertY: false };
  /** Distance actually used after collision (smoothed). */
  currentDistance = 4.2;
  currentFov = 58;
  /** Last computed obstruction: true when the camera was pulled in by a wall. */
  obstructed = false;

  private readonly pivot = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private readonly hitA = new THREE.Vector3();
  private readonly hitB = new THREE.Vector3();

  /** Applies raw mouse delta (pixels) to yaw/pitch. */
  applyMouse(dx: number, dy: number) {
    const k = 0.0022 * this.settings.sensitivity;
    this.yaw -= dx * k;
    const sign = this.settings.invertY ? -1 : 1;
    this.pitch = THREE.MathUtils.clamp(this.pitch + sign * dy * k * 0.85, -0.25, 1.2);
  }

  /** Forward direction (on the ground plane) that the camera looks along. */
  forwardXZ(): { x: number; z: number } {
    return { x: -Math.sin(this.yaw), z: -Math.cos(this.yaw) };
  }

  update(
    dt: number,
    feet: THREE.Vector3,
    mode: CameraMode,
    colliders: THREE.Box3[],
    camera: THREE.PerspectiveCamera,
  ) {
    const prof = CAMERA_PROFILES[mode];
    const f = this.forwardXZ();
    // right = forward x up
    const rx = -f.z, rz = f.x;

    this.pivot.set(
      feet.x + rx * prof.shoulder,
      feet.y + prof.height,
      feet.z + rz * prof.shoulder,
    );

    const cosP = Math.cos(this.pitch), sinP = Math.sin(this.pitch);
    const dirX = Math.sin(this.yaw) * cosP;
    const dirY = sinP;
    const dirZ = Math.cos(this.yaw) * cosP;

    // Smoothly move toward the profile distance first, then apply obstruction.
    const wantDist = prof.distance;
    const rate = wantDist > this.currentDistance ? prof.pushOut : prof.pullIn;
    this.currentDistance += (wantDist - this.currentDistance) * (1 - Math.exp(-rate * dt));

    let dist = this.currentDistance;
    this.obstructed = false;
    this.hitA.copy(this.pivot);
    this.hitB.set(this.pivot.x + dirX * dist, this.pivot.y + dirY * dist, this.pivot.z + dirZ * dist);
    let nearest = Infinity;
    for (const box of colliders) {
      const t = segmentAABBHit(this.hitA, this.hitB, box);
      if (t !== null && t < nearest) nearest = t;
    }
    if (nearest !== Infinity) {
      const blocked = Math.max(MIN_DISTANCE, nearest * dist - WALL_MARGIN);
      if (blocked < dist) {
        this.obstructed = true;
        dist = blocked;
        // Snap in quickly so the camera never sits inside a wall for long.
        this.currentDistance = dist;
      }
    }

    this.desired.set(this.pivot.x + dirX * dist, this.pivot.y + dirY * dist, this.pivot.z + dirZ * dist);
    camera.position.copy(this.desired);
    camera.lookAt(this.pivot);

    const fovLerp = 1 - Math.exp(-4 * dt);
    this.currentFov += (prof.fov - this.currentFov) * fovLerp;
    if (Math.abs(camera.fov - this.currentFov) > 0.01) {
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }
  }
}
