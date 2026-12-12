export type Quality = 'low' | 'medium' | 'high';

export interface SettingsData {
  quality: Quality;
  resolutionScale: number; // 50..100 percent
  cameraSensitivity: number; // 0.2..3.0
  volume: number; // 0..1
  showFps: boolean;
  invertY: boolean;
  /** Small window instead of fullscreen landscape. Off by default. */
  browserView: boolean;
}

export interface QualityPreset {
  pixelRatioCap: number;
  shadowMapSize: number;
  shadows: boolean;
  particles: number;
  /** Cap on simultaneous transient effect meshes (rings, shells, slashes). */
  fadingMeshes: number;
  shadowsSoft: boolean;
  fogDensity: number;
}

export const QUALITY: Record<Quality, QualityPreset> = {
  low: { pixelRatioCap: 1, shadowMapSize: 512, shadows: false, particles: 120, fadingMeshes: 8, shadowsSoft: false, fogDensity: 0.016 },
  medium: { pixelRatioCap: 1.25, shadowMapSize: 1024, shadows: true, particles: 260, fadingMeshes: 16, shadowsSoft: false, fogDensity: 0.013 },
  high: { pixelRatioCap: 2, shadowMapSize: 2048, shadows: true, particles: 420, fadingMeshes: 24, shadowsSoft: true, fogDensity: 0.011 },
};

const KEY = 'mortal-clash.settings.v1';

export const DEFAULT_SETTINGS: SettingsData = {
  quality: 'high',
  resolutionScale: 100,
  cameraSensitivity: 1,
  volume: 0.7,
  showFps: false,
  invertY: false,
  browserView: false,
};

class SettingsStore {
  value: SettingsData = { ...DEFAULT_SETTINGS };
  private listeners: Array<(s: SettingsData) => void> = [];

  load(): void {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SettingsData>;
      this.value = { ...DEFAULT_SETTINGS, ...parsed };
    } catch {
      this.value = { ...DEFAULT_SETTINGS };
    }
  }

  set(patch: Partial<SettingsData>): void {
    this.value = { ...this.value, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(this.value));
    } catch {
      /* storage can be blocked; the game still runs */
    }
    for (const fn of this.listeners) fn(this.value);
  }

  onChange(fn: (s: SettingsData) => void): void {
    this.listeners.push(fn);
  }

  get preset(): QualityPreset {
    return QUALITY[this.value.quality];
  }
}

export const settings = new SettingsStore();
settings.load();
