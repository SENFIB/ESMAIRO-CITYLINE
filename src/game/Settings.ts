export type Quality = 'low' | 'medium' | 'high';
export interface GameSettings {
  quality: Quality;
  timeOfDay: number; // 0-24
  rain: boolean;
  traffic: boolean;
  mouseSensitivity: number; // 0.2 .. 3
  invertMouseY: boolean;
}
const KEY = 'esmairo-settings-v1';
export const defaultSettings: GameSettings = { quality: 'medium', timeOfDay: 12, rain: false, traffic: true, mouseSensitivity: 1, invertMouseY: false };
export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...defaultSettings };
    return { ...defaultSettings, ...(JSON.parse(raw) as Partial<GameSettings>) };
  } catch { return { ...defaultSettings }; }
}
export function saveSettings(s: GameSettings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ }
}
