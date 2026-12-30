import { describe, it, expect } from 'vitest';
import { BLOCKS, districtAtWorld, planBlock, District } from '../src/game/CityPlan';
import { buildSidewalkGraph, PedestrianSim, SPAWN_MIN, SPAWN_MAX, DESPAWN_RADIUS, Footprint, SIDEWALK_OFFSET, SUBDIV_STEP } from '../src/game/PedestrianSim';

const BLOCK = 46, ROAD = 14, PITCH = BLOCK + ROAD, HALF = (BLOCKS * PITCH) / 2;
const roadLines = Array.from({ length: BLOCKS + 1 }, (_, k) => -HALF + k * PITCH);

// Building footprints from the same planner the world uses (no DOM needed).
const boxes: Footprint[] = [];
for (let bz = 0; bz < BLOCKS; bz++) for (let bx = 0; bx < BLOCKS; bx++) {
  for (const b of planBlock(bx, bz, BLOCK, PITCH, HALF).boxes) {
    boxes.push({ min: { x: b.x - b.w / 2, z: b.z - b.d / 2 }, max: { x: b.x + b.w / 2, z: b.z + b.d / 2 } });
  }
}
const districtAt = (x: number, z: number): District | null => districtAtWorld(x, z, BLOCK, PITCH, HALF);
const graph = () => buildSidewalkGraph(roadLines, HALF, boxes);

function seeded(seed: number) {
  let t = seed;
  return () => { t = (t * 1664525 + 1013904223) >>> 0; return t / 4294967296; };
}
const insideBuilding = (x: number, z: number, pad = 0.3) =>
  boxes.some((b) => x > b.min.x - pad && x < b.max.x + pad && z > b.min.z - pad && z < b.max.z + pad);

describe('sidewalk graph', () => {
  it('has nodes, and the largest connected component covers most of them', () => {
    const nodes = graph();
    expect(nodes.length).toBeGreaterThan(800); // subdivided sidewalk lanes, not just intersections
    const seen = new Set<number>([0]);
    const stack = [0];
    while (stack.length) {
      const i = stack.pop()!;
      for (const e of nodes[i].edges) if (!seen.has(e.to)) { seen.add(e.to); stack.push(e.to); }
    }
    expect(seen.size / nodes.length).toBeGreaterThan(0.8);
  });

  it('never routes an edge through a building', () => {
    const nodes = graph();
    for (const n of nodes) for (const e of n.edges) {
      const t = nodes[e.to];
      expect(insideBuilding((n.x + t.x) / 2, (n.z + t.z) / 2, 0.2)).toBe(false);
    }
  });

  it('has node spacing close to the target and symmetric edges', () => {
    const nodes = graph();
    let maxLen = 0;
    for (let i = 0; i < nodes.length; i++) for (const e of nodes[i].edges) {
      const t = nodes[e.to];
      maxLen = Math.max(maxLen, Math.hypot(t.x - nodes[i].x, t.z - nodes[i].z));
      expect(t.edges.some((b) => b.to === i)).toBe(true);
    }
    expect(maxLen).toBeLessThan(SUBDIV_STEP * 1.5);
  });

  it('marks crosswalks only where an edge crosses a road line', () => {
    const nodes = graph();
    let crossings = 0;
    for (const n of nodes) for (const e of n.edges) {
      if (!e.crossing) continue;
      crossings++;
      const t = nodes[e.to];
      const straddles = (a: number, b: number, r: number) => Math.min(a, b) < r && Math.max(a, b) > r;
      const crosses = roadLines.some((r) => straddles(n.x, t.x, r) || straddles(n.z, t.z, r));
      expect(crosses).toBe(true);
    }
    expect(crossings).toBeGreaterThan(0);
  });

  it('keeps every node on a sidewalk (out of the road strips)', () => {
    for (const n of graph()) {
      if (districtAt(n.x, n.z) !== null) continue; // sidewalk or block edge
      // Road-strip nodes are only allowed on a crosswalk.
      expect(n.edges.some((e) => e.crossing)).toBe(true);
    }
    expect(SIDEWALK_OFFSET).toBeGreaterThan(7); // lanes sit inside the block edge, not on the asphalt
  });
});

describe('pedestrian agents', () => {
  it('spawns only in the spawn ring around the player', () => {
    const sim = new PedestrianSim(graph(), districtAt, { rng: seeded(7) });
    const player = { x: 0, z: 0 };
    for (let i = 0; i < 600; i++) sim.trySpawn(player);
    expect(sim.agents.length).toBeGreaterThan(0);
    for (const a of sim.agents) {
      const d = Math.hypot(a.x, a.z);
      expect(d).toBeGreaterThanOrEqual(SPAWN_MIN - 1e-6);
      expect(d).toBeLessThanOrEqual(SPAWN_MAX + 1e-6);
    }
  });

  it('walks along sidewalks without entering buildings', () => {
    const sim = new PedestrianSim(graph(), districtAt, { rng: seeded(21) });
    const player = { x: -400, z: -400 }; // far away: no awareness triggers
    for (let i = 0; i < 400; i++) sim.trySpawn({ x: 0, z: 0 });
    expect(sim.agents.length).toBeGreaterThan(3);
    const start = sim.agents.map((a) => ({ x: a.x, z: a.z }));
    for (let step = 0; step < 60 * 20; step++) {
      sim.update(1 / 60, player, []);
      for (const a of sim.agents) expect(insideBuilding(a.x, a.z)).toBe(false);
    }
    const moved = sim.agents.some((a, i) => Math.hypot(a.x - start[i].x, a.z - start[i].z) > 1);
    expect(moved).toBe(true);
  });

  it('stops and faces the player when close', () => {
    const sim = new PedestrianSim(graph(), districtAt, { rng: seeded(3), maxAgents: 1 });
    const node = graph()[10];
    sim.agents.push({ id: 1, x: node.x, z: node.z, heading: 0, speed: 1.2, node: node.edges[0].to, prev: 10,
      state: 'walk', timer: 0, district: 'downtown', appearance: 0, crossing: false });
    const a = sim.agents[0];
    const player = { x: node.x + 2, z: node.z };
    for (let i = 0; i < 30; i++) sim.update(1 / 30, player, []);
    expect(a.state).toBe('face');
    expect(Math.hypot(a.x - node.x, a.z - node.z)).toBeLessThan(1e-6);
    expect(Math.atan2(Math.sin(a.heading - Math.PI / 2), Math.cos(a.heading - Math.PI / 2))).toBeLessThan(0.5);
  });

  it('yields to a moving vehicle ahead and resumes afterwards', () => {
    const sim = new PedestrianSim(graph(), districtAt, { rng: seeded(5), maxAgents: 1 });
    const node = graph()[12];
    sim.agents.push({ id: 1, x: node.x, z: node.z, heading: 0, speed: 1.2, node: node.edges[0].to, prev: 12,
      state: 'walk', timer: 0, district: 'downtown', appearance: 0, crossing: false });
    const a = sim.agents[0];
    // Vehicle 4 m away, heading toward the pedestrian (+x direction of travel = -x from car side).
    const vehicle = { x: node.x + 4, z: node.z, heading: -Math.PI / 2, speed: 8 };
    sim.update(1 / 30, { x: -400, z: -400 }, [vehicle]);
    expect(a.state).toBe('yield');
    expect(a.speed).toBe(0);
    for (let i = 0; i < 90; i++) sim.update(1 / 30, { x: -400, z: -400 }, []);
    expect(a.state).not.toBe('yield');
  });

  it('despawns agents that move beyond the despawn radius', () => {
    const sim = new PedestrianSim(graph(), districtAt, { rng: seeded(9) });
    for (let i = 0; i < 400; i++) sim.trySpawn({ x: 0, z: 0 });
    const n = sim.agents.length;
    sim.despawnFar({ x: 0, z: 0 });
    expect(sim.agents.length).toBe(n); // all within spawn range
    sim.despawnFar({ x: 1000, z: 1000 });
    expect(sim.agents.length).toBe(0);
    expect(DESPAWN_RADIUS).toBeGreaterThan(SPAWN_MAX);
  });

  it('respects the agent cap', () => {
    const sim = new PedestrianSim(graph(), districtAt, { rng: seeded(11), maxAgents: 5 });
    for (let i = 0; i < 2000; i++) sim.trySpawn({ x: 0, z: 0 });
    expect(sim.agents.length).toBeLessThanOrEqual(5);
  });
});
