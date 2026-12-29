import { describe, it, expect } from 'vitest';
import { planDownloads, sha256Hex } from '../src/game/AssetManager';

describe('asset manager', () => {
  it('plans only missing/changed assets (no duplicate downloads)', () => {
    const manifest = { gameVersion: '0.1.0', assets: [
      { id: 'core', url: '/a', version: '1', sha256: 'aaa', size: 10 },
      { id: 'city-north', url: '/b', version: '2', sha256: 'bbb', size: 20 },
      { id: 'tex-hd', url: '/c', version: '1', sha256: 'ccc', size: 30 },
    ]};
    const cached = new Map([['core', { version: '1', sha256: 'aaa' }], ['city-north', { version: '1', sha256: 'old' }]]);
    const plan = planDownloads(manifest, cached);
    expect(plan.map((a) => a.id).sort()).toEqual(['city-north', 'tex-hd']);
  });
  it('sha256 is deterministic', async () => {
    const buf = new TextEncoder().encode('esmairo').buffer;
    const a = await sha256Hex(buf);
    const b = await sha256Hex(buf);
    expect(a).toBe(b);
    expect(a).toHaveLength(64);
  });
});
