import { describe, it, expect } from 'vitest';
import { stepVehicle, DEFAULT_VEHICLE_PARAMS, VehicleState } from '../src/game/VehiclePhysics';
import { tunedParams } from '../src/game/Vehicle';
import { CONCEPT_GT } from '../src/game/Vehicle';

const P = DEFAULT_VEHICLE_PARAMS;
const run = (s: VehicleState, steps: number, input: { throttle: number; brake: boolean; steer: number }, p = P) => {
  let st = s;
  for (let i = 0; i < steps; i++) st = stepVehicle(st, p, input, 1 / 60);
  return st;
};

describe('vehicle dynamics (extended)', () => {
  it('reverse: negative throttle drives backwards and is speed-limited', () => {
    const s = run({ x: 0, z: 0, heading: 0, speed: 0, steer: 0 }, 600, { throttle: -1, brake: false, steer: 0 });
    expect(s.speed).toBeLessThan(0);
    expect(s.speed).toBeGreaterThanOrEqual(-P.maxReverse - 0.01);
    expect(s.z).toBeLessThan(0);
  });

  it('low-grip tuning starts sliding sooner than high-grip tuning in the same moderate corner', () => {
    const high = { ...P, grip: 0.95 };
    const low = { ...P, grip: 0.55 };
    const start: VehicleState = { x: 0, z: 0, heading: 0, speed: 25, steer: 0 };
    // ~0.25 s into a moderate corner (before the lateral speed hits its cap).
    const a = run(start, 15, { throttle: 0.2, brake: false, steer: 0.15 }, high);
    const b = run(start, 15, { throttle: 0.2, brake: false, steer: 0.15 }, low);
    expect(Math.abs(b.lat ?? 0)).toBeGreaterThan(Math.abs(a.lat ?? 0));
  });

  it('sport tuning is quicker to top speed than comfort tuning', () => {
    const sport = tunedParams(CONCEPT_GT.params, 'sport');
    const comfort = tunedParams(CONCEPT_GT.params, 'comfort');
    expect(sport.maxSpeed).toBeGreaterThan(comfort.maxSpeed);
    expect(sport.accel).toBeGreaterThan(comfort.accel);
    const a = run({ x: 0, z: 0, heading: 0, speed: 0, steer: 0 }, 120, { throttle: 1, brake: false, steer: 0 }, sport);
    const b = run({ x: 0, z: 0, heading: 0, speed: 0, steer: 0 }, 120, { throttle: 1, brake: false, steer: 0 }, comfort);
    expect(a.speed).toBeGreaterThan(b.speed);
  });

  it('braking from speed decelerates monotonically', () => {
    let s: VehicleState = { x: 0, z: 0, heading: 0, speed: 25, steer: 0 };
    let last = s.speed;
    for (let i = 0; i < 60; i++) {
      s = stepVehicle(s, P, { throttle: 0, brake: true, steer: 0 }, 1 / 60);
      expect(s.speed).toBeLessThanOrEqual(last + 1e-9);
      last = s.speed;
    }
  });

  it('state without lat stays finite (backwards compatibility)', () => {
    const s = stepVehicle({ x: 0, z: 0, heading: 0, speed: 10, steer: 0.2 }, P, { throttle: 0.5, brake: false, steer: 0.5 }, 1 / 60);
    expect(Number.isFinite(s.x) && Number.isFinite(s.z) && Number.isFinite(s.heading)).toBe(true);
  });
});
