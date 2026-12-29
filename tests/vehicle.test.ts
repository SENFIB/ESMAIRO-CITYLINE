import { describe, it, expect } from 'vitest';
import { stepVehicle, DEFAULT_VEHICLE_PARAMS, speedKmh } from '../src/game/VehiclePhysics';

describe('vehicle physics', () => {
  it('accelerates forward with throttle', () => {
    let s = { x: 0, z: 0, heading: 0, speed: 0, steer: 0 };
    for (let i = 0; i < 60; i++) s = stepVehicle(s, DEFAULT_VEHICLE_PARAMS, { throttle: 1, brake: false, steer: 0 }, 1 / 60);
    expect(s.speed).toBeGreaterThan(5);
    expect(s.z).toBeGreaterThan(1);
  });
  it('brakes to stop', () => {
    let s = { x: 0, z: 0, heading: 0, speed: 20, steer: 0 };
    for (let i = 0; i < 120; i++) s = stepVehicle(s, DEFAULT_VEHICLE_PARAMS, { throttle: 0, brake: true, steer: 0 }, 1 / 60);
    expect(Math.abs(s.speed)).toBeLessThan(2);
  });
  it('turns when steering', () => {
    let s = { x: 0, z: 0, heading: 0, speed: 10, steer: 0 };
    for (let i = 0; i < 60; i++) s = stepVehicle(s, DEFAULT_VEHICLE_PARAMS, { throttle: 0.5, brake: false, steer: 1 }, 1 / 60);
    expect(s.heading).toBeGreaterThan(0.2);
  });
  it('respects max speed', () => {
    let s = { x: 0, z: 0, heading: 0, speed: 0, steer: 0 };
    for (let i = 0; i < 600; i++) s = stepVehicle(s, DEFAULT_VEHICLE_PARAMS, { throttle: 1, brake: false, steer: 0 }, 1 / 60);
    expect(s.speed).toBeLessThanOrEqual(DEFAULT_VEHICLE_PARAMS.maxSpeed + 0.01);
  });
  it('speedKmh converts correctly', () => {
    expect(speedKmh(10)).toBe(36);
  });
});
