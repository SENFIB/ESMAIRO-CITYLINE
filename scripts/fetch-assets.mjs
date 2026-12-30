// Fetches large third-party model files that are NOT stored in Git (Git LFS is unavailable in some
// environments). Each file is pinned to an upstream commit and verified by SHA-256 before it is used.
// Source: KhronosGroup/glTF-Sample-Assets (CarConcept, CC-BY 4.0). See docs/ASSETS.md.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = [
  {
    target: 'public/assets/models/CarConcept.glb',
    url: 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/6927e3f720516e33929f0361d564a2c075f4b3d2/Models/CarConcept/glTF-Binary/CarConcept.glb',
    sha256: 'c272098089d78c5cd9fd9f24ff50ee8acf8d932c55f2d55fc10adb6c8998966b',
    size: 11778688,
  },
];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

for (const a of ASSETS) {
  const path = join(root, a.target);
  if (existsSync(path)) {
    const buf = readFileSync(path);
    if (sha256(buf) === a.sha256) {
      console.log(`[assets] ok ${a.target}`);
      continue;
    }
    console.log(`[assets] checksum mismatch for ${a.target}, re-downloading`);
  }
  console.log(`[assets] downloading ${a.url}`);
  const res = await fetch(a.url);
  if (!res.ok) throw new Error(`download failed ${res.status} for ${a.url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const got = sha256(buf);
  if (got !== a.sha256 || buf.length !== a.size) {
    throw new Error(`verification failed for ${a.target}: sha256 ${got}, size ${buf.length}`);
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, buf);
  console.log(`[assets] verified ${a.target} (${buf.length} bytes)`);
}
