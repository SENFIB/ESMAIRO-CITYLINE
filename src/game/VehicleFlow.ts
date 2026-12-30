/**
 * Timeline for entering and leaving a vehicle. Pure logic (no Three.js) so transitions are unit-tested.
 *
 * Enter:  foot -> approach -> openDoorIn -> seatIn -> closeDoorIn -> driving
 * Exit:   driving -> openDoorOut -> seatOut -> closeDoorOut -> foot
 */
export type FlowMode =
  | 'foot' | 'approach' | 'openDoorIn' | 'seatIn' | 'closeDoorIn'
  | 'driving' | 'openDoorOut' | 'seatOut' | 'closeDoorOut';

export const FLOW_DURATION = {
  openDoorIn: 0.7,
  seatIn: 1.1,
  closeDoorIn: 0.5,
  openDoorOut: 0.6,
  seatOut: 1.0,
  closeDoorOut: 0.5,
} as const;

export const MAX_EXIT_SPEED = 1.5; // m/s, must be nearly stopped to get out

const NEXT: Partial<Record<FlowMode, FlowMode>> = {
  openDoorIn: 'seatIn',
  seatIn: 'closeDoorIn',
  closeDoorIn: 'driving',
  openDoorOut: 'seatOut',
  seatOut: 'closeDoorOut',
  closeDoorOut: 'foot',
};

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export class VehicleFlow {
  mode: FlowMode = 'foot';
  /** Seconds spent in the current timed step. */
  t = 0;

  /** Starts entering. Only valid on foot. */
  requestEnter(): boolean {
    if (this.mode !== 'foot') return false;
    this.mode = 'approach';
    this.t = 0;
    return true;
  }

  /** Starts leaving. Only valid while driving and nearly stopped. */
  requestExit(speed: number): boolean {
    if (this.mode !== 'driving' || Math.abs(speed) > MAX_EXIT_SPEED) return false;
    this.enter('openDoorOut');
    return true;
  }

  /** Cancels approach (player walked away or the car was lost). */
  cancelApproach() {
    if (this.mode === 'approach') this.mode = 'foot';
  }

  private enter(mode: FlowMode) { this.mode = mode; this.t = 0; }

  /**
   * Advances the timeline. `arrived` is true when the player reached the door (approach step).
   * Returns the new mode when a transition happened.
   */
  advance(dt: number, arrived: boolean): FlowMode | null {
    if (this.mode === 'approach') {
      if (arrived) { this.enter('openDoorIn'); return this.mode; }
      return null;
    }
    const dur = (FLOW_DURATION as Record<string, number>)[this.mode];
    if (dur === undefined) return null;
    this.t += dt;
    if (this.t >= dur) {
      const next = NEXT[this.mode];
      if (next) { this.enter(next); return next; }
    }
    return null;
  }

  /** Progress (0..1) of the current timed step. */
  progress(): number {
    const dur = (FLOW_DURATION as Record<string, number>)[this.mode];
    return dur ? Math.min(1, this.t / dur) : 0;
  }

  /**
   * Door opening target for the current mode (0 closed .. 1 open), eased.
   * The door is open while the player is in or out of the seat.
   */
  doorTarget(): number {
    switch (this.mode) {
      case 'openDoorIn': return easeInOut(this.progress());
      case 'seatIn': return 1;
      case 'closeDoorIn': return 1 - easeInOut(this.progress());
      case 'openDoorOut': return easeInOut(this.progress());
      case 'seatOut': return 1;
      case 'closeDoorOut': return 1 - easeInOut(this.progress());
      default: return 0;
    }
  }

  /** True while the player is locked into the car sequence (no free movement, no vehicle control). */
  isBusy(): boolean {
    return this.mode !== 'foot' && this.mode !== 'driving';
  }

  /** True when the player's body is seated in the car (driving or during the seat-in/out steps). */
  isSeated(): boolean {
    return this.mode === 'driving' || this.mode === 'closeDoorIn' || this.mode === 'openDoorOut';
  }
}
