import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CharacterAsset } from './CharacterModel';
import { PedestrianSim, buildSidewalkGraph, Footprint, VehicleSnapshot } from './PedestrianSim';
import { District } from './CityPlan';
import { roadLine } from './World';

/** Clothing tints multiplied into the shared character materials for appearance variety. */
const TINTS = [0xffffff, 0xb8c4d6, 0xd6b8a0, 0xa8d0b0, 0xc8b0d8, 0xe0d0a0, 0x9ab0c8, 0xd8a8a8, 0xb0b8b0, 0xc0c0e0, 0xe8d8c0, 0x8fa0b0];
const VISUAL_POOL = 14;
const VISUAL_RANGE = 70;

interface Visual {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  walk: THREE.AnimationAction;
  idle: THREE.AnimationAction;
  agentId: number;
  moving: boolean;
}

/**
 * Pedestrian NPCs: a pure simulation (PedestrianSim) plus a bounded pool of animated Xbot visuals.
 * Only the nearest agents get a skinned model; the rest are simulated but not drawn.
 */
export class Pedestrians {
  group = new THREE.Group();
  readonly sim: PedestrianSim;
  private visuals: Visual[] = [];
  private spawnTimer = 0;
  private despawnTimer = 0;
  private assignTimer = 0;

  constructor(scene: THREE.Scene, character: CharacterAsset, layout: { half: number; pitch: number; blocks: number; colliders: THREE.Box3[]; districtAt: (x: number, z: number) => District | null }) {
    const lines = Array.from({ length: layout.blocks + 1 }, (_, k) => roadLine(k, layout.pitch, layout.half));
    const boxes: Footprint[] = layout.colliders;
    const nodes = buildSidewalkGraph(lines, layout.half, boxes);
    this.sim = new PedestrianSim(nodes, layout.districtAt);

    for (let i = 0; i < VISUAL_POOL; i++) {
      const root = cloneSkinned(character.root) as THREE.Group;
      root.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          const cloned = mats.map((m) => (m as THREE.MeshStandardMaterial).clone());
          cloned.forEach((m) => m.color.multiply(new THREE.Color(TINTS[i % TINTS.length])));
          o.material = Array.isArray(o.material) ? cloned : cloned[0];
        }
      });
      root.visible = false;
      const mixer = new THREE.AnimationMixer(root);
      const idleClip = character.clips.get('idle');
      const walkClip = character.clips.get('walk');
      if (!idleClip || !walkClip) throw new Error('Character clips idle/walk missing for pedestrians');
      const idle = mixer.clipAction(idleClip); idle.setLoop(THREE.LoopRepeat, Infinity);
      const walk = mixer.clipAction(walkClip); walk.setLoop(THREE.LoopRepeat, Infinity);
      idle.play(); walk.play(); walk.weight = 0;
      this.group.add(root);
      this.visuals.push({ root, mixer, walk, idle, agentId: -1, moving: false });
    }
    scene.add(this.group);
  }

  get count() { return this.sim.agents.length; }

  update(dt: number, player: { x: number; z: number }, vehicles: VehicleSnapshot[]) {
    this.spawnTimer += dt;
    if (this.spawnTimer > 0.15) {
      this.spawnTimer = 0;
      for (let k = 0; k < 3; k++) this.sim.trySpawn(player);
    }
    this.despawnTimer += dt;
    if (this.despawnTimer > 1) { this.despawnTimer = 0; this.sim.despawnFar(player); }

    this.sim.update(dt, player, vehicles);

    this.assignTimer += dt;
    if (this.assignTimer > 0.2 || this.visuals.some((v) => v.agentId >= 0 && !this.sim.agents.some((a) => a.id === v.agentId))) {
      this.assignTimer = 0;
      this.assignVisuals(player);
    }

    for (const v of this.visuals) {
      const a = v.agentId >= 0 ? this.sim.agents.find((x) => x.id === v.agentId) : undefined;
      if (!a) { v.root.visible = false; v.agentId = -1; continue; }
      v.root.visible = true;
      v.root.position.set(a.x, 0, a.z);
      v.root.rotation.y = a.heading;
      const moving = a.state === 'walk' && a.speed > 0.05;
      const w = moving ? 1 : 0;
      v.walk.weight += (w - v.walk.weight) * Math.min(1, dt * 6);
      v.idle.weight = 1 - v.walk.weight;
      v.mixer.update(dt);
    }
  }

  private assignVisuals(player: { x: number; z: number }) {
    const near = this.sim.agents
      .map((a) => ({ a, d: Math.hypot(a.x - player.x, a.z - player.z) }))
      .filter((e) => e.d < VISUAL_RANGE)
      .sort((p, q) => p.d - q.d)
      .slice(0, this.visuals.length);
    const taken = new Set(near.map((e) => e.a.id));
    // Free visuals whose agent is no longer among the nearest.
    for (const v of this.visuals) if (v.agentId >= 0 && !taken.has(v.agentId)) { v.agentId = -1; v.root.visible = false; }
    const assigned = new Set(this.visuals.map((v) => v.agentId));
    for (const { a } of near) {
      if (assigned.has(a.id)) continue;
      const free = this.visuals.find((v) => v.agentId < 0);
      if (!free) break;
      free.agentId = a.id;
      assigned.add(a.id);
    }
  }
}
