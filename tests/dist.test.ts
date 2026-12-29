import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Validates the built game output. Runs after `vite build` (skipped when dist/ is absent).
const dist = join(process.cwd(), 'dist');
const built = existsSync(join(dist, 'index.html'));

describe.skipIf(!built)('built game output', () => {
  const html = built ? readFileSync(join(dist, 'index.html'), 'utf8') : '';

  it('uses relative asset paths (works from http root and from packaged app)', () => {
    expect(html).not.toMatch(/(src|href)="\/assets\//);
    expect(html).toMatch(/src="\.\/assets\/[^"]+\.js"/);
  });

  it('every referenced script/stylesheet exists on disk', () => {
    const refs = [...html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)].map((m) => m[1]);
    expect(refs.length).toBeGreaterThan(0);
    for (const r of refs) expect(existsSync(join(dist, r)), r).toBe(true);
  });

  it('contains the game entry module', () => {
    expect(html).toContain('type="module"');
  });
});
