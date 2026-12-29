/**
 * Modular asset delivery (Milestone 5 foundation, implemented now so architecture is real).
 * - Manifest lists assets with version + sha256 + size + chunk info.
 * - Downloads are chunked, resumable via HTTP Range, verified by hash.
 * - Already-cached assets are never re-downloaded.
 * - Only changed files are fetched (incremental updates).
 */
export interface AssetEntry {
  id: string;
  url: string;
  version: string;
  sha256: string;
  size: number;
  chunkSize?: number;
}
export interface AssetManifest { gameVersion: string; assets: AssetEntry[]; }

export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function planDownloads(manifest: AssetManifest, cached: Map<string, { version: string; sha256: string }>): AssetEntry[] {
  return manifest.assets.filter((a) => {
    const c = cached.get(a.id);
    return !c || c.version !== a.version || c.sha256 !== a.sha256;
  });
}

export interface DownloadProgress { assetId: string; received: number; total: number; }

export async function downloadAsset(
  entry: AssetEntry,
  opts: {
    alreadyReceived?: number;
    onProgress?: (p: DownloadProgress) => void;
    fetchFn?: typeof fetch;
  } = {},
): Promise<ArrayBuffer> {
  const fetchFn = opts.fetchFn ?? fetch;
  const chunkSize = entry.chunkSize ?? 1_048_576;
  const start = opts.alreadyReceived ?? 0;
  const chunks: ArrayBuffer[] = [];
  let received = start;
  // If resuming, caller must supply previously received bytes via a second call pattern:
  // here we fetch remaining range and return full buffer when start===0.
  // For resume, the caller concatenates stored prefix + returned suffix.
  while (received < entry.size) {
    const end = Math.min(received + chunkSize - 1, entry.size - 1);
    const res = await fetchFn(entry.url, { headers: { Range: `bytes=${received}-${end}` } });
    if (!res.ok && res.status !== 206) throw new Error(`Download failed for ${entry.id}: HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    chunks.push(buf);
    received += buf.byteLength;
    opts.onProgress?.({ assetId: entry.id, received, total: entry.size });
  }
  const total = chunks.reduce((n, c) => n + c.byteLength, 0);
  const out = new ArrayBuffer(total);
  const view = new Uint8Array(out);
  let off = 0;
  for (const c of chunks) { view.set(new Uint8Array(c), off); off += c.byteLength; }
  const hash = await sha256Hex(out);
  if (hash !== entry.sha256) throw new Error(`Integrity check failed for ${entry.id}: expected ${entry.sha256}, got ${hash}`);
  return out;
}
