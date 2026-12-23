import { useCallback, useState } from 'react';

export type TouchMode = 'auto' | 'always' | 'never';

export interface GameOptions {
  sound: boolean;
  volume: number;
  ambience: boolean;
  showReach: boolean;
  touch: TouchMode;
}

const KEY = 'the-ridge:ascension:options';

export const DEFAULT_OPTIONS: GameOptions = { sound: true, volume: 0.7, ambience: true, showReach: true, touch: 'auto' };

export function loadOptions(): GameOptions {
  try {
    return { ...DEFAULT_OPTIONS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<GameOptions>) };
  } catch {
    return DEFAULT_OPTIONS;
  }
}

export function useOptions(): [GameOptions, (patch: Partial<GameOptions>) => void] {
  const [options, setOptions] = useState(loadOptions);
  const update = useCallback((patch: Partial<GameOptions>) => {
    setOptions(current => {
      const next = { ...current, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        /* stockage indisponible dans certaines iframes : le réglage vaut pour la session */
      }
      return next;
    });
  }, []);
  return [options, update];
}

export const usesTouch = (mode: TouchMode) => mode === 'always' || (mode === 'auto' && window.matchMedia('(pointer: coarse)').matches);
