import { SETTINGS_KEY, storage } from './save';

export interface Settings { quality: 'low' | 'medium' | 'high'; music: number; sfx: number; calm: boolean }

export function loadSettings(): Settings {
  const o = (storage.read(SETTINGS_KEY) ?? {}) as Partial<Settings>;
  const vol = (v: unknown, d: number) => (typeof v === 'number' && v >= 0 && v <= 1 ? v : d);
  return {
    quality: o.quality === 'low' || o.quality === 'medium' || o.quality === 'high' ? o.quality : matchMedia('(pointer: coarse)').matches ? 'medium' : 'high',
    music: vol(o.music, 0.7),
    sfx: vol(o.sfx, 0.8),
    calm: typeof o.calm === 'boolean' ? o.calm : matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
}
