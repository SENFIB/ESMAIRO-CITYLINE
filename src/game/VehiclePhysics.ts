/**
 * Arcade-realistic vehicle dynamics on the ground plane (unit-testable, no Three.js).
 * Longitudinal: throttle/brake/drag with speed limits. Lateral: bicycle-model yaw plus a
 * friction-circle style slip term, so low-grip tunings drift at high lateral acceleration.
 */
export interface VehicleState {
  x: number; z: number; heading: number; // radians, forward = (sin h, cos h)
  speed: number;                         // m/s, forward component (signed)
  steer: number;                         // front-wheel angle, radians
  lat?: number;                          // m/s, sideways (slip) component
}
export interface VehicleParams {
  maxSpeed: number; maxReverse: number; accel: number; brake: number; drag: number;
  grip: number;        // 0..1, tyre friction coefficient proxy
  wheelBase: number;   // m
  maxSteerAngle: number; // rad
}

/** Baseline parameters used by tests and as the default tuning. */
export const DEFAULT_VEHICLE_PARAMS: VehicleParams = {
  maxSpeed: 55, maxReverse: 12, accel: 14, brake: 30, drag: 0.35, grip: 0.86, wheelBase: 2.7, maxSteerAngle: 0.55,
};

const GRIP_ACCEL_SCALE = 12; // m/s^2 at grip = 1 before the tyres start to slide

export function stepVehicle(s: VehicleState, p: VehicleParams, input: { throttle: number; brake: boolean; steer: number }, dt: number): VehicleState {
  const h = Math.min(dt, 0.05);
  let speed = s.speed;
  if (input.throttle !== 0) speed += p.accel * input.throttle * h;
  if (input.brake) {
    if (speed > 0.5) speed -= p.brake * h;
    else if (speed < -0.5) speed += p.brake * h;
    else speed = 0;
  }
  speed -= speed * p.drag * h; // drag + rolling resistance
  if (Math.abs(speed) < 0.05 && input.throttle === 0) speed = 0;
  speed = Math.max(-p.maxReverse, Math.min(p.maxSpeed, speed));

  const steerTarget = input.steer * p.maxSteerAngle;
  const steer = s.steer + (steerTarget - s.steer) * Math.min(1, h * 8);
  const speedFactor = Math.min(1, Math.abs(speed) / 8);
  const yawRate = (speed / p.wheelBase) * Math.tan(steer) * (0.4 + 0.6 * speedFactor);
  const heading = s.heading + yawRate * h;

  // Lateral dynamics: centripetal acceleration beyond the grip limit makes the car slide outward.
  let lat = s.lat ?? 0;
  const aLat = speed * yawRate;
  const excess = Math.max(0, Math.abs(aLat) - p.grip * GRIP_ACCEL_SCALE);
  lat += -Math.sign(aLat) * excess * 0.6 * h;
  lat *= Math.exp(-2 * p.grip * h); // tyres regain grip
  const maxLat = Math.max(0.3, Math.abs(speed)) * 0.35;
  lat = Math.max(-maxLat, Math.min(maxLat, lat));

  const fx = Math.sin(heading), fz = Math.cos(heading);
  const rx = Math.cos(heading), rz = -Math.sin(heading); // right-hand vector
  const x = s.x + (fx * speed + rx * lat) * h;
  const z = s.z + (fz * speed + rz * lat) * h;
  return { x, z, heading, speed, steer, lat };
}

export function speedKmh(speed: number) { return Math.round(Math.abs(speed) * 3.6); }
