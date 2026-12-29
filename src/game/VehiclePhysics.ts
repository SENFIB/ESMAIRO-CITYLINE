/** Pure arcade vehicle physics — unit-testable, no Three.js dependency. */
export interface VehicleState {
  x: number; z: number; heading: number; // radians, 0 = +Z
  speed: number; // m/s, signed
  steer: number; // -1..1
}
export interface VehicleParams {
  maxSpeed: number; // m/s
  maxReverse: number;
  accel: number; // m/s^2
  brake: number;
  drag: number; // 1/s
  grip: number; // lateral grip factor 0..1 (higher = less drift)
  wheelBase: number;
  maxSteerAngle: number; // radians
}
export const DEFAULT_VEHICLE_PARAMS: VehicleParams = {
  maxSpeed: 55, maxReverse: 12, accel: 14, brake: 30, drag: 0.35, grip: 0.86, wheelBase: 2.7, maxSteerAngle: 0.55,
};

export function stepVehicle(s: VehicleState, p: VehicleParams, input: { throttle: number; brake: boolean; steer: number }, dt: number): VehicleState {
  const clampedDt = Math.min(dt, 0.05);
  let speed = s.speed;
  if (input.throttle > 0) speed += p.accel * input.throttle * clampedDt;
  else if (input.throttle < 0) speed += p.accel * input.throttle * clampedDt; // reverse
  if (input.brake) {
    if (speed > 0.5) speed -= p.brake * clampedDt;
    else if (speed < -0.5) speed += p.brake * clampedDt;
    else speed = 0;
  }
  // drag + rolling resistance
  speed -= speed * p.drag * clampedDt;
  if (Math.abs(speed) < 0.05 && input.throttle === 0) speed = 0;
  speed = Math.max(-p.maxReverse, Math.min(p.maxSpeed, speed));

  // steering: bicycle-model inspired yaw
  const steerTarget = input.steer * p.maxSteerAngle;
  const steer = s.steer + (steerTarget - s.steer) * Math.min(1, clampedDt * 8);
  const speedFactor = Math.min(1, Math.abs(speed) / 8);
  const yawRate = (speed / p.wheelBase) * Math.tan(steer) * (0.4 + 0.6 * speedFactor);
  const heading = s.heading + yawRate * clampedDt;
  const x = s.x + Math.sin(heading) * speed * clampedDt;
  const z = s.z + Math.cos(heading) * speed * clampedDt;
  return { x, z, heading, speed, steer };
}

export function speedKmh(speed: number) { return Math.round(Math.abs(speed) * 3.6); }
