// Pure city layout rules (no rendering). The world is a 5x5 grid of blocks; each block has a district.
// Kept free of three.js rendering so it can be unit-tested and reused by NPC and traffic systems.

export type District = 'downtown' | 'commercial' | 'residential' | 'industrial' | 'park' | 'parking';

const CODE: Record<string, District> = {
  D: 'downtown', C: 'commercial', R: 'residential', I: 'industrial', P: 'park', K: 'parking',
};

/** Row = block z index (0..4, north to south), column = block x index (0..4, west to east). */
export const DISTRICT_ROWS = [
  'RRCPI',
  'RCDCI',
  'KCDDC',
  'RRCPI',
  'RKRRR',
] as const;

export const BLOCKS = DISTRICT_ROWS.length;

export function districtOfBlock(bx: number, bz: number): District {
  const row = DISTRICT_ROWS[bz];
  const code = row?.[bx];
  if (!code || !CODE[code]) throw new Error(`no district for block ${bx},${bz}`);
  return CODE[code];
}

export interface BoxSpec {
  /** centre in world space */
  x: number; y: number; z: number;
  w: number; h: number; d: number;
  color: string;
  /** optional pyramidal roof on top of this box (height in metres) */
  roofHeight?: number;
}

export interface BlockPlan {
  bx: number; bz: number;
  district: District;
  cx: number; cz: number;
  boxes: BoxSpec[];
  trees: { x: number; z: number }[];
  /** parking stall centres (world space), for painted markings */
  stalls: { x: number; z: number; rot: number }[];
}

export function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PALETTE: Record<string, string[]> = {
  downtown: ['#5b6b7f', '#4b5563', '#7d8796', '#3f4b5c'],
  commercial: ['#a9836b', '#b8a58c', '#8c7a6b', '#c2b59b'],
  residential: ['#e8dcc4', '#d9c7a7', '#c6d3d8', '#e0b9a0'],
  industrial: ['#7a7f86', '#6e7a6a'],
};

const pick = <T,>(rng: () => number, list: readonly T[]) => list[Math.floor(rng() * list.length)];

/**
 * Deterministic building layout for one block. Footprints stay inside the block with a margin,
 * so the road corridors and sidewalks always stay clear.
 */
export function planBlock(bx: number, bz: number, blockSize: number, pitch: number, half: number, seed = 1337): BlockPlan {
  const district = districtOfBlock(bx, bz);
  const cx = -half + pitch * bx + pitch / 2;
  const cz = -half + pitch * bz + pitch / 2;
  const rng = mulberry32(seed + bx * 101 + bz * 977);
  const boxes: BoxSpec[] = [];
  const trees: { x: number; z: number }[] = [];
  const stalls: { x: number; z: number; rot: number }[] = [];
  const q = blockSize / 4; // quadrant offset from block centre
  const add = (b: BoxSpec) => boxes.push(b);

  if (district === 'downtown') {
    // Three towers with a setback crown: a tall base and a narrower top box.
    const spots = [[-q, -q], [q, -q * 0.2], [-q * 0.4, q]];
    for (const [ox, oz] of spots) {
      const w = 12 + rng() * 5, d = 12 + rng() * 5, h = 38 + rng() * 42;
      const color = pick(rng, PALETTE.downtown);
      add({ x: cx + ox, y: h / 2, z: cz + oz, w, h, d, color });
      add({ x: cx + ox, y: h + 2.5, z: cz + oz, w: w * 0.6, h: 5, d: d * 0.6, color: '#2d3748' });
    }
  } else if (district === 'commercial') {
    const spots = [[-q, -q], [q, -q], [0, q]];
    for (const [ox, oz] of spots) {
      const w = 13 + rng() * 4, d = 13 + rng() * 4, h = 14 + rng() * 9;
      add({ x: cx + ox, y: h / 2, z: cz + oz, w, h, d, color: pick(rng, PALETTE.commercial) });
      // ground-floor shopfront band in a darker tone
      add({ x: cx + ox, y: 1.6, z: cz + oz + d / 2 + 0.05, w: w * 0.9, h: 2.6, d: 0.3, color: '#2b3340' });
    }
  } else if (district === 'residential') {
    const spots = [[-q, -q], [q, -q], [-q, q], [q, q]];
    for (const [ox, oz] of spots) {
      if (rng() < 0.15) continue; // some lots are gardens
      const w = 9 + rng() * 2, d = 9 + rng() * 2, h = 6 + rng() * 2;
      add({ x: cx + ox, y: h / 2, z: cz + oz, w, h, d, color: pick(rng, PALETTE.residential), roofHeight: 3.2 });
    }
    for (let i = 0; i < 2; i++) trees.push({ x: cx + (rng() - 0.5) * blockSize * 0.7, z: cz + (rng() - 0.5) * blockSize * 0.7 });
  } else if (district === 'industrial') {
    const spots = [[-q * 1.1, 0], [q * 1.1, 0]];
    for (const [ox, oz] of spots) {
      const w = 16 + rng() * 3, d = 22 + rng() * 3, h = 9 + rng() * 2;
      add({ x: cx + ox, y: h / 2, z: cz + oz, w, h, d, color: pick(rng, PALETTE.industrial) });
    }
    // Stack / chimney
    add({ x: cx + q * 1.5, y: 9, z: cz - q * 1.5, w: 2.2, h: 18, d: 2.2, color: '#5a5f66' });
  } else if (district === 'park') {
    for (let i = 0; i < 9; i++) {
      trees.push({ x: cx + (rng() - 0.5) * (blockSize - 8), z: cz + (rng() - 0.5) * (blockSize - 8) });
    }
  } else if (district === 'parking') {
    // Two rows of stalls with the aisle between them.
    for (let row = -1; row <= 1; row += 2) {
      for (let i = -4; i <= 4; i++) {
        stalls.push({ x: cx + i * 3.2, z: cz + row * 6, rot: 0 });
      }
    }
  }

  return { bx, bz, district, cx, cz, boxes, trees, stalls };
}

export function districtAtWorld(x: number, z: number, blockSize: number, pitch: number, half: number): District | null {
  const bx = Math.floor((x + half) / pitch);
  const bz = Math.floor((z + half) / pitch);
  if (bx < 0 || bz < 0 || bx >= BLOCKS || bz >= BLOCKS) return null;
  // Roads sit between blocks; a point in the road corridor belongs to no district.
  const localX = x + half - bx * pitch;
  const localZ = z + half - bz * pitch;
  const margin = (pitch - blockSize) / 2;
  if (localX < margin || localX > pitch - margin || localZ < margin || localZ > pitch - margin) return null;
  return districtOfBlock(bx, bz);
}
