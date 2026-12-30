import * as THREE from 'three';
import { collideCircle } from './World';
import { CharacterAsset } from './CharacterModel';
import { SeatPose, SeatTargets } from './SeatPose';

type AnimState = 'idle' | 'walk' | 'run' | 'sneak';

/** Maps logical states to clip names inside Xbot.glb. */
const CLIP_FOR: Record<AnimState, string> = { idle: 'idle', walk: 'walk', run: 'run', sneak: 'sneak_pose' };
const BASE_SPEED = { walk: 2.4, run: 6.2, sneak: 1.6 };
const WALK_SPEED = 4.2;
const SPRINT_SPEED = 9;
const CROUCH_SPEED = 2;
const CROSSFADE = 0.22;
const TURN_RATE = 12; // rad/s damping for body yaw

export class Player {
  group = new THREE.Group();
  pos = new THREE.Vector3(0, 0, 8);
  velY = 0;
  grounded = true;
  heading = Math.PI;
  speed = 0;
  /** Current animation state (for tests and HUD). */
  animState: AnimState | 'air' | 'landing' = 'idle';
  ready = false;

  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<AnimState, THREE.AnimationAction>();
  private current: AnimState | null = null;
  private landingTimer = 0;
  private wasGrounded = true;
  private crouchAmount = 0;
  private modelRoot: THREE.Object3D | null = null;
  /** Procedural seated pose (null until the character is attached). */
  seat: SeatPose | null = null;

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  /** Attaches the loaded humanoid and builds the locomotion animation set. */
  attach(asset: CharacterAsset) {
    this.group.add(asset.root);
    this.mixer = new THREE.AnimationMixer(asset.root);
    for (const state of Object.keys(CLIP_FOR) as AnimState[]) {
      const clip = asset.clips.get(CLIP_FOR[state]);
      if (!clip) throw new Error(`Character clip missing: ${CLIP_FOR[state]}`);
      const action = this.mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      this.actions.set(state, action);
    }
    this.modelRoot = asset.root;
    this.seat = new SeatPose(asset.root);
    this.play('idle');
    this.ready = true;
  }

  private play(state: AnimState) {
    if (this.current === state) return;
    const next = this.actions.get(state)!;
    next.reset().play();
    if (this.current) {
      this.actions.get(this.current)!.crossFadeTo(next, CROSSFADE, true);
    }
    this.current = state;
    this.animState = state;
  }

  update(dt: number, moveX: number, moveZ: number, camYaw: number, run: boolean, jump: boolean, colliders: THREE.Box3[], crouch = false) {
    const moving = Math.hypot(moveX, moveZ) > 0.01;
    const targetSpeed = crouch ? CROUCH_SPEED : run ? SPRINT_SPEED : WALK_SPEED;

    // Camera-relative movement direction.
    const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
    const wx = moveX * cos - moveZ * sin;
    const wz = moveX * sin + moveZ * cos;
    const len = Math.hypot(wx, wz);
    if (len > 0.01) {
      const nx = wx / len, nz = wz / len;
      // Smooth acceleration/deceleration toward target speed.
      const desired = targetSpeed;
      this.speed += (desired - this.speed) * (1 - Math.exp(-(desired > this.speed ? 6 : 9) * dt));
      this.pos.x += nx * this.speed * dt;
      this.pos.z += nz * this.speed * dt;
      this.setHeadingTarget(Math.atan2(nx, nz));
    } else {
      this.speed += (0 - this.speed) * (1 - Math.exp(-9 * dt));
      if (this.speed < 0.02) this.speed = 0;
    }

    // Gravity and jump (no jump while crouched).
    if (jump && this.grounded && !crouch) { this.velY = 7.5; this.grounded = false; }
    this.velY -= 22 * dt;
    this.pos.y += this.velY * dt;
    if (this.pos.y <= 0) { this.pos.y = 0; this.velY = 0; this.grounded = true; }
    if (!this.wasGrounded && this.grounded) this.landingTimer = 0.25;
    this.wasGrounded = this.grounded;
    collideCircle(this.pos, 0.45, colliders);
    const bound = 170;
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -bound, bound);
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, -bound, bound);

    this.updateAnimation(dt, moving, run, crouch);

    // Smooth body yaw toward heading (shortest arc).
    const diff = Math.atan2(Math.sin(this.heading - this.group.rotation.y), Math.cos(this.heading - this.group.rotation.y));
    this.group.rotation.y += diff * (1 - Math.exp(-TURN_RATE * dt));
    this.group.position.copy(this.pos);
    // Crouch: ease the body height down (the sneak clip supplies the bent-knee pose).
    const targetCrouch = crouch && this.grounded ? 1 : 0;
    this.crouchAmount += (targetCrouch - this.crouchAmount) * (1 - Math.exp(-12 * dt));
    if (this.modelRoot) this.modelRoot.scale.y = 1 - 0.12 * this.crouchAmount;
    if (this.mixer) this.mixer.update(dt);
  }

  private setHeadingTarget(h: number) { this.heading = h; }

  private updateAnimation(dt: number, moving: boolean, run: boolean, crouch: boolean) {
    if (!this.ready) return;
    if (!this.grounded) {
      this.animState = 'air';
      this.play('idle');
      return;
    }
    if (this.landingTimer > 0) {
      this.landingTimer -= dt;
      this.animState = 'landing';
      this.play('sneak');
      this.setTimeScale('sneak', 0.0001);
      return;
    }
    if (crouch) {
      this.play('sneak');
      this.setTimeScale('sneak', moving ? Math.max(0.3, this.speed / BASE_SPEED.sneak) : 0.0001);
      return;
    }
    if (!moving && this.speed < 0.3) {
      this.play('idle');
      this.setTimeScale('idle', 1);
      return;
    }
    if (run && this.speed > 5) {
      this.play('run');
      this.setTimeScale('run', Math.max(0.5, this.speed / BASE_SPEED.run));
    } else {
      this.play('walk');
      this.setTimeScale('walk', Math.max(0.3, this.speed / BASE_SPEED.walk));
    }
  }

  private setTimeScale(state: AnimState, s: number) {
    const a = this.actions.get(state);
    if (a) a.timeScale = s;
  }

  /** Walks automatically in a world direction (used while approaching a vehicle door). */
  autoWalk(dirX: number, dirZ: number, dt: number, colliders: THREE.Box3[]) {
    this.update(dt, dirX, dirZ, 0, false, false, colliders, false);
  }

  /**
   * Places the character during scripted vehicle sequences. Does not run free movement.
   * pose: 'stand' (idle), 'walk' (walk cycle along the path), 'seated' (frozen crouch pose
   * used as the seated pose; the asset has no sitting clip).
   */
  place(pos: THREE.Vector3, heading: number, pose: 'stand' | 'walk' | 'seated', dt: number) {
    this.pos.copy(pos);
    this.grounded = true; this.velY = 0;
    const diff = Math.atan2(Math.sin(heading - this.heading), Math.cos(heading - this.heading));
    this.heading += diff * (1 - Math.exp(-TURN_RATE * dt));
    this.group.position.copy(pos);
    this.group.rotation.y = this.heading;
    if (pose === 'walk') {
      this.speed = WALK_SPEED;
      this.play('walk');
      this.setTimeScale('walk', 1);
    } else if (pose === 'stand') {
      this.speed = 0;
      this.play('idle');
    } else {
      // Seated: the upper body keeps the idle clip; applySeat() then solves legs and arms onto the car.
      this.speed = 0;
      this.play('idle');
    }
    if (this.modelRoot) this.modelRoot.scale.y = 1;
    if (this.mixer) this.mixer.update(dt);
  }

  /**
   * Blends the procedural seated pose in. The body moves toward the seat by `weight` of the offset to the
   * pelvis target, then legs and arms are solved onto the pedals and steering rim.
   */
  applySeat(t: SeatTargets, weight: number) {
    if (!this.seat) return;
    const w = THREE.MathUtils.clamp(weight, 0, 1);
    if (w <= 0) return;
    this.group.updateMatrixWorld(true);
    const delta = t.hip.clone().sub(this.seat.hipWorld()).multiplyScalar(w);
    this.group.position.add(delta);
    this.pos.copy(this.group.position);
    this.group.updateMatrixWorld(true);
    this.seat.apply(t, w);
  }

  /** Hides the head only (cockpit view) so the eye is not inside the skull. */
  setHeadHidden(hidden: boolean) { this.seat?.setHeadHidden(hidden); }

  /** Hides or shows the body (e.g., when driving). */
  setVisible(v: boolean) { this.group.visible = v; }

  /** Current locomotion blend info for debugging and tests. */
  debugState() {
    return { state: this.animState, speed: this.speed, grounded: this.grounded, heading: this.heading };
  }
}
