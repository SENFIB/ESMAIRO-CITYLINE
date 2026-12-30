/** Garage data: paint/rim/tuning options, and persistent save data with validation. */
export type PaintId = 'carmine' | 'pearl' | 'graphite';
export type RimId = 'chrome' | 'black' | 'gold';
export type TuningId = 'sport' | 'comfort';

export const PAINTS: Record<PaintId, { name: string; color: number }> = {
  carmine: { name: 'قرمز کارمین', color: 0x8c1a22 },
  pearl: { name: 'سفید مروارید', color: 0xe4e0d6 },
  graphite: { name: 'خاکستری گرافیت', color: 0x2b2e35 },
};
export const RIMS: Record<RimId, { name: string; color: number; metalness: number; roughness: number }> = {
  chrome: { name: 'کروم', color: 0xc9ced6, metalness: 1, roughness: 0.22 },
  black: { name: 'مشکی مات', color: 0x17191c, metalness: 0.6, roughness: 0.45 },
  gold: { name: 'طلایی', color: 0xb8903a, metalness: 1, roughness: 0.3 },
};
export const TUNINGS: Record<TuningId, { name: string; description: string; maxSpeedScale: number; gripScale: number; steerScale: number; accelScale: number }> = {
  sport: { name: 'اسپرت', description: 'شتاب و چسبندگی بیشتر، فرمان سریع‌تر', maxSpeedScale: 1.0, gripScale: 1.04, steerScale: 1.0, accelScale: 1.05 },
  comfort: { name: 'راحت', description: 'نرم‌تر، لغزش زودتر، سرعت کمی کمتر', maxSpeedScale: 0.9, gripScale: 0.93, steerScale: 0.9, accelScale: 0.92 },
};

export interface GameSave {
  version: 1;
  vehicle: { paint: PaintId; rims: RimId; tuning: TuningId; stored: boolean };
  world: { player: { x: number; z: number }; car: { x: number; z: number; heading: number } };
}

export const DEFAULT_SAVE: GameSave = {
  version: 1,
  vehicle: { paint: 'carmine', rims: 'chrome', tuning: 'sport', stored: false },
  world: { player: { x: -2.5, z: -26 }, car: { x: -4.5, z: -20, heading: 0 } },
};

export const SAVE_KEY = 'esmairo-save-v1';

/** Validates untrusted (possibly corrupted) JSON and fills missing fields with defaults. */
export function sanitizeSave(raw: unknown): GameSave {
  const d = DEFAULT_SAVE;
  if (!raw || typeof raw !== 'object') return structuredClone(d);
  const r = raw as Partial<GameSave>;
  const v = (r.vehicle ?? {}) as Partial<GameSave['vehicle']>;
  const w = (r.world ?? {}) as Partial<GameSave['world']>;
  const num = (x: unknown, fallback: number) => (typeof x === 'number' && Number.isFinite(x) ? x : fallback);
  const pick = <T extends string>(x: unknown, allowed: Record<T, unknown>, fallback: T): T =>
    (typeof x === 'string' && x in allowed ? (x as T) : fallback);
  return {
    version: 1,
    vehicle: {
      paint: pick<PaintId>(v.paint, PAINTS, d.vehicle.paint),
      rims: pick<RimId>(v.rims, RIMS, d.vehicle.rims),
      tuning: pick<TuningId>(v.tuning, TUNINGS, d.vehicle.tuning),
      stored: typeof v.stored === 'boolean' ? v.stored : d.vehicle.stored,
    },
    world: {
      player: { x: num(w.player?.x, d.world.player.x), z: num(w.player?.z, d.world.player.z) },
      car: {
        x: num(w.car?.x, d.world.car.x),
        z: num(w.car?.z, d.world.car.z),
        heading: num(w.car?.heading, d.world.car.heading),
      },
    },
  };
}

export interface KeyValueStore { getItem(k: string): string | null; setItem(k: string, v: string): void; }

export function loadSave(store: KeyValueStore | null = safeLocalStorage()): GameSave {
  try {
    const txt = store?.getItem(SAVE_KEY);
    if (!txt) return structuredClone(DEFAULT_SAVE);
    return sanitizeSave(JSON.parse(txt));
  } catch {
    return structuredClone(DEFAULT_SAVE); // corrupted JSON -> defaults, never crash
  }
}

export function writeSave(save: GameSave, store: KeyValueStore | null = safeLocalStorage()): boolean {
  try {
    store?.setItem(SAVE_KEY, JSON.stringify(sanitizeSave(save)));
    return !!store;
  } catch {
    return false; // quota or private mode
  }
}

function safeLocalStorage(): KeyValueStore | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}
