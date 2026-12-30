import { describe, it, expect } from 'vitest';
import { VehicleFlow, FLOW_DURATION, MAX_EXIT_SPEED } from '../src/game/VehicleFlow';

function run(f: VehicleFlow, seconds: number, dt = 1 / 60) {
  for (let t = 0; t < seconds; t += dt) f.advance(dt, false);
}

describe('VehicleFlow enter/exit timeline', () => {
  it('enter sequence passes every step in order and ends driving', () => {
    const f = new VehicleFlow();
    expect(f.requestEnter()).toBe(true);
    expect(f.mode).toBe('approach');
    expect(f.advance(0.1, false)).toBeNull();      // still walking
    expect(f.advance(0.1, true)).toBe('openDoorIn'); // arrived at the door
    const order: string[] = [];
    for (let i = 0; i < 2000 && f.mode !== 'driving'; i++) {
      const next = f.advance(1 / 60, false);
      if (next) order.push(next);
    }
    expect(order).toEqual(['seatIn', 'closeDoorIn', 'driving']);
  });

  it('cannot enter while already busy or driving', () => {
    const f = new VehicleFlow();
    f.requestEnter();
    expect(f.requestEnter()).toBe(false);
  });

  it('exit is refused while the car is moving', () => {
    const f = new VehicleFlow();
    f.requestEnter(); f.advance(0, true); run(f, 5);
    expect(f.mode).toBe('driving');
    expect(f.requestExit(MAX_EXIT_SPEED + 1)).toBe(false);
    expect(f.mode).toBe('driving');
    expect(f.requestExit(0)).toBe(true);
    expect(f.mode).toBe('openDoorOut');
  });

  it('exit sequence returns to foot', () => {
    const f = new VehicleFlow();
    f.requestEnter(); f.advance(0, true); run(f, 5);
    f.requestExit(0);
    run(f, FLOW_DURATION.openDoorOut + FLOW_DURATION.seatOut + FLOW_DURATION.closeDoorOut + 0.1);
    expect(f.mode).toBe('foot');
  });

  it('door target opens fully while seated and closes when done', () => {
    const f = new VehicleFlow();
    f.requestEnter(); f.advance(0, true);
    expect(f.doorTarget()).toBeCloseTo(0, 5);
    run(f, FLOW_DURATION.openDoorIn * 0.999);
    expect(f.doorTarget()).toBeGreaterThan(0.95);
    run(f, 0.01 + FLOW_DURATION.seatIn);
    expect(f.mode).toBe('closeDoorIn');
    expect(f.doorTarget()).toBeCloseTo(1, 1);
    run(f, FLOW_DURATION.closeDoorIn + 0.01);
    expect(f.mode).toBe('driving');
    expect(f.doorTarget()).toBe(0);
  });

  it('isBusy blocks free control during the sequence and isSeated tracks the body', () => {
    const f = new VehicleFlow();
    expect(f.isBusy()).toBe(false);
    f.requestEnter();
    expect(f.isBusy()).toBe(true);
    expect(f.isSeated()).toBe(false);
    f.advance(0, true);
    run(f, FLOW_DURATION.openDoorIn + FLOW_DURATION.seatIn + 0.05);
    expect(f.isSeated()).toBe(true);
  });

  it('cancelApproach returns to foot', () => {
    const f = new VehicleFlow();
    f.requestEnter();
    f.cancelApproach();
    expect(f.mode).toBe('foot');
  });
});
