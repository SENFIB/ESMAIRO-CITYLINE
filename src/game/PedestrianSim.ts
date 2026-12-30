// Pure pedestrian simulation (no rendering). Agents walk a sidewalk graph built from the road grid.
// Behaviour: wander along sidewalks, stop and face the player, yield to vehicles and to each other,
// cross roads only at crosswalk edges, and spawn/despawn by district density around the player.
import { District } from './CityPlan';

export interface Footprint { min: { x: number; z: number }; max: { x: number; z: number } }
export interface Vec2 { x: number; z: number }
export interface VehicleSnapshot { x: number; z: number; heading: number; speed: number }

/** Sidewalk lanes sit this far from each road centre line (inside the block edge strip). */
export const SIDEWALK_OFFSET = 8;
const CLEARANCE = 0.4;      // body radius used when testing walkable geometry
const SAMPLE_STEP = 1.0;    // metres between collision samples along an edge
export const SUBDIV_STEP = 5; // target spacing of pedestrian graph nodes (metres)
export const MAX_AGENTS = 60;
export const DESPAWN_RADIUS = 110;
export const SPAWN_MIN = 25;
export const SPAWN_MAX = 60;

export interface GraphNode { x: number; z: number; edges: { to: number; crossing: boolean }[] }

export function districtDensity(d: District | null): number {
  switch (d) {
    case 'downtown': return 1.0;
    case 'commercial': return 0.9;
    case 'residential': return 0.5;
    case 'park': return 0.6;
    case 'industrial': return 0.12;
    case 'parking': return 0.05;
    default: return 0;
  }
}

function insideAny(x: number, z: number, boxes: Footprint[], pad: number): boolean {
  for (const b of boxes) {
    if (x > b.min.x - pad && x < b.max.x + pad && z > b.min.z - pad && z < b.max.z + pad) return true;
  }
  return false;
}

function segmentClear(a: Vec2, b: Vec2, boxes: Footprint[]): boolean {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(2, Math.ceil(len / SAMPLE_STEP));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (insideAny(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, boxes, CLEARANCE)) return false;
  }
  return true;
}

/**
 * Builds the sidewalk graph. Nodes are crossings of sidewalk lanes (two per road line).
 * Edges along a lane are kept only if they are free of buildings. An edge that crosses a road
 * (between the two lanes of one road line) is a crosswalk.
 */
export function buildSidewalkGraph(roadLines: number[], half: number, boxes: Footprint[]): GraphNode[] {
  const xs = [...new Set(roadLines.flatMap((r) => [r - SIDEWALK_OFFSET, r + SIDEWALK_OFFSET]))]
    .filter((x) => Math.abs(x) < half - 2).sort((a, b) => a - b);
  const zs = xs.slice();
  const nodes: GraphNode[] = [];
  const index = new Map<string, number>();
  for (const x of xs) for (const z of zs) {
    if (insideAny(x, z, boxes, CLEARANCE)) continue;
    index.set(`${x},${z}`, nodes.length);
    nodes.push({ x, z, edges: [] });
  }
  const link = (a: GraphNode, b: GraphNode, crossing: boolean) => {
    if (!segmentClear(a, b, boxes)) return;
    const ia = index.get(`${a.x},${a.z}`)!, ib = index.get(`${b.x},${b.z}`)!;
    a.edges.push({ to: ib, crossing });
    b.edges.push({ to: ia, crossing });
  };
  for (const [i, x] of xs.entries()) for (const z of zs) {
    const a = nodes[index.get(`${x},${z}`) ?? -1];
    if (!a) continue;
    const nx = xs[i + 1];
    if (nx !== undefined) {
      const b = nodes[index.get(`${nx},${z}`) ?? -1];
      if (b) link(a, b, isRoadBetween(x, nx, roadLines));
    }
    const nz = zs[zs.indexOf(z) + 1];
    if (nz !== undefined) {
      const b = nodes[index.get(`${x},${nz}`) ?? -1];
      if (b) link(a, b, isRoadBetween(z, nz, roadLines));
    }
  }
  return subdivide(nodes, SUBDIV_STEP, roadLines);
}

/**
 * Splits every walkable edge into segments of about `step` metres, so pedestrians have nodes along
 * the whole sidewalk (not only at lane intersections). Sub-segments inherit the parent's crossing flag.
 */
export function subdivide(base: GraphNode[], step: number, roadLines: number[]): GraphNode[] {
  const out: GraphNode[] = base.map((n) => ({ x: n.x, z: n.z, edges: [] }));
  const link = (a: number, b: number, crossing: boolean) => {
    out[a].edges.push({ to: b, crossing });
    out[b].edges.push({ to: a, crossing });
  };
  base.forEach((a, i) => {
    for (const e of a.edges) {
      if (e.to < i) continue; // each undirected edge once
      const b = base[e.to];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const k = Math.max(1, Math.round(len / step));
      let prev = i;
      // A sub-segment is a crosswalk only if it straddles a road centre line.
      const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      for (let s = 1; s <= k; s++) {
        const p0 = at((s - 1) / k), p1 = at(s / k);
        const crossing = e.crossing && isRoadBetween(p0.x, p1.x, roadLines) || e.crossing && isRoadBetween(p0.z, p1.z, roadLines);
        if (s < k) {
          out.push({ x: p1.x, z: p1.z, edges: [] });
          const idx = out.length - 1;
          link(prev, idx, crossing);
          prev = idx;
        } else {
          link(prev, e.to, crossing);
        }
      }
    }
  });
  return out;
}

/** True when the two lanes straddle a road centre line (the segment crosses the road). */
function isRoadBetween(a: number, b: number, roadLines: number[]): boolean {
  return roadLines.some((r) => a < r && b > r);
}

export interface Agent {
  id: number;
  x: number; z: number;
  heading: number;
  speed: number;
  node: number;        // node the agent is walking toward
  prev: number;        // node it came from
  state: 'walk' | 'idle' | 'yield' | 'face';
  timer: number;       // seconds left in the current state
  district: District | null;
  appearance: number;  // index into the visual variants
  crossing: boolean;   // currently on a crosswalk edge
}

export interface SimOptions {
  rng?: () => number;
  maxAgents?: number;
}

export class PedestrianSim {
  readonly agents: Agent[] = [];
  private nextId = 1;
  private rng: () => number;
  readonly maxAgents: number;

  constructor(readonly nodes: GraphNode[], readonly districtAt: (x: number, z: number) => District | null, opts: SimOptions = {}) {
    this.rng = opts.rng ?? Math.random;
    this.maxAgents = opts.maxAgents ?? MAX_AGENTS;
  }

  /**
   * Spawns one agent. A candidate point is sampled uniformly in the spawn ring around the player
   * and snapped to the nearest graph node (grid index), so no attempts are wasted on far nodes.
   */
  trySpawn(player: Vec2): Agent | null {
    if (this.agents.length >= this.maxAgents || this.nodes.length === 0) return null;
    const ang = this.rng() * Math.PI * 2;
    const rad = SPAWN_MIN + this.rng() * (SPAWN_MAX - SPAWN_MIN);
    const i = this.nearestNode(player.x + Math.cos(ang) * rad, player.z + Math.sin(ang) * rad);
    if (i < 0) return null;
    const n = this.nodes[i];
    const d = Math.hypot(n.x - player.x, n.z - player.z);
    if (d < SPAWN_MIN || d > SPAWN_MAX || n.edges.length === 0) return null;
    const district = this.districtAt(n.x, n.z);
    if (this.rng() > districtDensity(district)) return null;
    if (this.agents.some((a) => Math.hypot(a.x - n.x, a.z - n.z) < 2.5)) return null;
    const to = n.edges[Math.floor(this.rng() * n.edges.length)].to;
    const a: Agent = {
      id: this.nextId++, x: n.x, z: n.z, heading: Math.atan2(this.nodes[to].x - n.x, this.nodes[to].z - n.z),
      speed: 1.1 + this.rng() * 0.5, node: to, prev: i, state: 'walk', timer: 0,
      district, appearance: Math.floor(this.rng() * 12), crossing: false,
    };
    this.agents.push(a);
    return a;
  }

  /** Nearest graph node to a point, via a uniform grid built once (cell size = SUBDIV_STEP * 4). */
  private nearestNode(x: number, z: number): number {
    if (!this.grid) this.buildGrid();
    const { cell, map, minX, minZ, cols, rows } = this.grid!;
    const cx = Math.min(cols - 1, Math.max(0, Math.floor((x - minX) / cell)));
    const cz = Math.min(rows - 1, Math.max(0, Math.floor((z - minZ) / cell)));
    let best = -1, bestD = Infinity;
    for (let r = 0; r <= 2; r++) {
      for (let gz = cz - r; gz <= cz + r; gz++) for (let gx = cx - r; gx <= cx + r; gx++) {
        if (gx < 0 || gz < 0 || gx >= cols || gz >= rows) continue;
        for (const idx of map.get(gx + gz * cols) ?? []) {
          const n = this.nodes[idx];
          const d = (n.x - x) ** 2 + (n.z - z) ** 2;
          if (d < bestD) { bestD = d; best = idx; }
        }
      }
      if (best >= 0 && bestD <= (r * cell) ** 2) break;
    }
    return best;
  }

  private grid: { cell: number; minX: number; minZ: number; cols: number; rows: number; map: Map<number, number[]> } | null = null;

  private buildGrid() {
    const cell = SUBDIV_STEP * 4;
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const n of this.nodes) { minX = Math.min(minX, n.x); minZ = Math.min(minZ, n.z); maxX = Math.max(maxX, n.x); maxZ = Math.max(maxZ, n.z); }
    const cols = Math.floor((maxX - minX) / cell) + 1, rows = Math.floor((maxZ - minZ) / cell) + 1;
    const map = new Map<number, number[]>();
    this.nodes.forEach((n, i) => {
      const k = Math.floor((n.x - minX) / cell) + Math.floor((n.z - minZ) / cell) * cols;
      const list = map.get(k);
      if (list) list.push(i); else map.set(k, [i]);
    });
    this.grid = { cell, minX, minZ, cols, rows, map };
  }

  /** Removes agents too far from the player. */
  despawnFar(player: Vec2) {
    for (let k = this.agents.length - 1; k >= 0; k--) {
      const a = this.agents[k];
      if (Math.hypot(a.x - player.x, a.z - player.z) > DESPAWN_RADIUS) this.agents.splice(k, 1);
    }
  }

  update(dt: number, player: Vec2, vehicles: VehicleSnapshot[]) {
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      a.timer = Math.max(0, a.timer - dt);

      // Player awareness: stop and face the player when close.
      const dp = Math.hypot(player.x - a.x, player.z - a.z);
      if (dp < 3.0 && a.state !== 'face') {
        a.state = 'face'; a.timer = 2.0;
      }
      // Vehicle awareness: yield when a moving vehicle is ahead and close.
      // Vehicle awareness: yield when a moving vehicle is close and the pedestrian is ahead of it.
      const threat = vehicles.some((v) => {
        if (Math.abs(v.speed) < 0.5) return false;
        const dx = a.x - v.x, dz = a.z - v.z; // pedestrian relative to vehicle
        const d = Math.hypot(dx, dz);
        if (d > 6) return false;
        const fx = Math.sin(v.heading), fz = Math.cos(v.heading); // vehicle forward
        return (dx * fx + dz * fz) / Math.max(d, 1e-6) > 0.2;
      });
      if (threat && a.state !== 'yield') { a.state = 'yield'; a.timer = 0.6; }

      // Collision avoidance between pedestrians: the later agent yields briefly.
      for (let j = 0; j < i; j++) {
        const b = this.agents[j];
        if (Math.hypot(a.x - b.x, a.z - b.z) < 0.7 && a.state === 'walk') { a.state = 'yield'; a.timer = 0.5; break; }
      }

      if (a.state === 'walk' && a.timer <= 0 && this.rng() < dt * 0.04) {
        a.state = 'idle'; a.timer = 2 + this.rng() * 4; // daily-life pause
      }
      if (a.state !== 'walk' && a.timer <= 0) a.state = 'walk';

      if (a.state === 'face') {
        this.turnToward(a, player.x - a.x, player.z - a.z, dt);
        if (a.timer <= 0) a.state = 'walk';
        continue;
      }
      if (a.state === 'idle' || a.state === 'yield') {
        a.speed = 0;
        continue;
      }

      // Walk toward the target node.
      const target = this.nodes[a.node];
      const dx = target.x - a.x, dz = target.z - a.z;
      const dist = Math.hypot(dx, dz);
      this.turnToward(a, dx, dz, dt);
      const step = 1.25 * dt;
      a.speed = 1.25;
      if (dist <= step) {
        a.x = target.x; a.z = target.z;
        this.chooseNext(a);
      } else {
        a.x += (dx / dist) * step;
        a.z += (dz / dist) * step;
      }
    }
  }

  private turnToward(a: Agent, dx: number, dz: number, dt: number) {
    const want = Math.atan2(dx, dz);
    const diff = Math.atan2(Math.sin(want - a.heading), Math.cos(want - a.heading));
    a.heading += diff * (1 - Math.exp(-8 * dt));
  }

  /** At a node, pick a continuing edge (avoid immediate U-turns unless it is a dead end). */
  private chooseNext(a: Agent) {
    const here = this.nodes[a.node];
    const options = here.edges.filter((e) => e.to !== a.prev);
    const pool = options.length ? options : here.edges;
    if (pool.length === 0) return;
    const pick = pool[Math.floor(this.rng() * pool.length)];
    a.prev = a.node;
    a.node = pick.to;
    a.crossing = pick.crossing;
  }
}
