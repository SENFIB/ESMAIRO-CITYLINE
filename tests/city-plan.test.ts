import { describe, it, expect } from 'vitest';
import { BLOCKS, DISTRICT_ROWS, District, districtAtWorld, districtOfBlock, planBlock } from '../src/game/CityPlan';

const BLOCK = 46, ROAD = 14, PITCH = BLOCK + ROAD, HALF = (BLOCKS * PITCH) / 2;
const plan = (bx: number, bz: number) => planBlock(bx, bz, BLOCK, PITCH, HALF);

describe('city district layout', () => {
  it('is a 5x5 grid with only known district codes', () => {
    expect(BLOCKS).toBe(5);
    for (const row of DISTRICT_ROWS) expect(row).toHaveLength(5);
  });

  it('contains every district type at least once', () => {
    const seen = new Set<District>();
    for (let bz = 0; bz < BLOCKS; bz++) for (let bx = 0; bx < BLOCKS; bx++) seen.add(districtOfBlock(bx, bz));
    expect([...seen].sort()).toEqual(['commercial', 'downtown', 'industrial', 'park', 'parking', 'residential']);
  });

  it('is deterministic for the same block', () => {
    expect(plan(2, 2).boxes).toEqual(plan(2, 2).boxes);
  });

  it('keeps every building footprint inside its block (roads stay clear)', () => {
    for (let bz = 0; bz < BLOCKS; bz++) for (let bx = 0; bx < BLOCKS; bx++) {
      const p = plan(bx, bz);
      for (const b of p.boxes) {
        expect(Math.abs(b.x - p.cx) + b.w / 2).toBeLessThanOrEqual(BLOCK / 2 + 1e-6);
        expect(Math.abs(b.z - p.cz) + b.d / 2).toBeLessThanOrEqual(BLOCK / 2 + 1e-6);
      }
    }
  });

  it('gives each district a distinct building character', () => {
    const maxH = (d: District) => {
      let m = 0;
      for (let bz = 0; bz < BLOCKS; bz++) for (let bx = 0; bx < BLOCKS; bx++) {
        if (districtOfBlock(bx, bz) !== d) continue;
        for (const b of plan(bx, bz).boxes) m = Math.max(m, b.h);
      }
      return m;
    };
    expect(maxH('downtown')).toBeGreaterThan(60);
    expect(maxH('residential')).toBeLessThan(10);
    expect(maxH('industrial')).toBeLessThan(25);
  });

  it('parks and parking lots have no buildings', () => {
    for (let bz = 0; bz < BLOCKS; bz++) for (let bx = 0; bx < BLOCKS; bx++) {
      const d = districtOfBlock(bx, bz);
      if (d === 'park' || d === 'parking') expect(plan(bx, bz).boxes).toHaveLength(0);
    }
    const lot = plan(...(findBlock('parking') as [number, number]));
    expect(lot.stalls.length).toBeGreaterThan(10);
  });

  it('reports the district of a world point; roads and outside return null', () => {
    const b = findBlock('downtown')!;
    const p = plan(b[0], b[1]);
    expect(districtAtWorld(p.cx, p.cz, BLOCK, PITCH, HALF)).toBe('downtown');
    expect(districtAtWorld(-30, 0, BLOCK, PITCH, HALF)).toBeNull(); // road line between block columns
    expect(districtAtWorld(HALF + 50, 0, BLOCK, PITCH, HALF)).toBeNull();
  });

  it('keeps the player spawn and garage positions on the road (regression)', () => {
    expect(districtAtWorld(-2.5, -26, BLOCK, PITCH, HALF)).toBeNull();
    expect(districtAtWorld(-30, -10, BLOCK, PITCH, HALF)).toBeNull(); // car spawn, on the vertical road
  });

  it('places road lines on block-cell boundaries, not through block centres', () => {
    for (let k = 0; k <= BLOCKS; k++) {
      const line = -HALF + k * PITCH;
      expect(districtAtWorld(line, 0, BLOCK, PITCH, HALF)).toBeNull();
    }
    for (let bx = 0; bx < BLOCKS; bx++) {
      const c = -HALF + bx * PITCH + PITCH / 2;
      expect(districtAtWorld(c, c, BLOCK, PITCH, HALF)).not.toBeNull();
    }
  });
});

function findBlock(d: District): [number, number] | undefined {
  for (let bz = 0; bz < BLOCKS; bz++) for (let bx = 0; bx < BLOCKS; bx++) {
    if (districtOfBlock(bx, bz) === d) return [bx, bz];
  }
  return undefined;
}
