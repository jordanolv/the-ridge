import type { ZoneId } from '../../../../../src/features/ascension/game/level';
import { clamp01, mix, rgb, smooth, type Rgb } from './color';

export interface Ambience {
  skyTop: Rgb;
  skyMid: Rgb;
  horizon: Rgb;
  rock: Rgb;
  rockDark: Rgb;
  haze: Rgb;
  snow: number;
}

const AMBIENCES: Record<ZoneId, Ambience> = {
  forest: { skyTop: rgb('#1d2a5e'), skyMid: rgb('#5d5b9e'), horizon: rgb('#f5b38b'), rock: rgb('#8b7360'), rockDark: rgb('#4a3a30'), haze: rgb('#c9a3b8'), snow: 0 },
  rock: { skyTop: rgb('#1a2c66'), skyMid: rgb('#4f6cb0'), horizon: rgb('#f1caa3'), rock: rgb('#7d8091'), rockDark: rgb('#3c3e4e'), haze: rgb('#aebbd8'), snow: 0.05 },
  ice: { skyTop: rgb('#15295f'), skyMid: rgb('#5a88c4'), horizon: rgb('#d9eef6'), rock: rgb('#7f8ea8'), rockDark: rgb('#39435c'), haze: rgb('#d6e6f2'), snow: 0.7 },
  summit: { skyTop: rgb('#0b0e26'), skyMid: rgb('#3d3080'), horizon: rgb('#ffb47c'), rock: rgb('#a3adc2'), rockDark: rgb('#4a5068'), haze: rgb('#f0c4c8'), snow: 1 },
};

const ORDER: ZoneId[] = ['forest', 'rock', 'ice', 'summit'];

const blend = (a: Ambience, b: Ambience, t: number): Ambience => ({
  skyTop: mix(a.skyTop, b.skyTop, t),
  skyMid: mix(a.skyMid, b.skyMid, t),
  horizon: mix(a.horizon, b.horizon, t),
  rock: mix(a.rock, b.rock, t),
  rockDark: mix(a.rockDark, b.rockDark, t),
  haze: mix(a.haze, b.haze, t),
  snow: a.snow + (b.snow - a.snow) * t,
});

export const ambienceOf = (zone: ZoneId) => AMBIENCES[zone];

/** L'ambiance glisse d'un palier à l'autre sur `fade` pixels autour de chaque frontière. */
export function ambienceAt(zones: readonly { id: ZoneId; to: number }[], y: number, fade = 260): Ambience {
  for (let i = 0; i < zones.length - 1; i++) {
    const edge = zones[i].to;
    if (y < edge - fade) return AMBIENCES[zones[i].id];
    if (y < edge + fade) return blend(AMBIENCES[zones[i].id], AMBIENCES[zones[i + 1].id], smooth(clamp01((y - (edge - fade)) / (2 * fade))));
  }
  return AMBIENCES[zones[zones.length - 1]?.id ?? 'summit'];
}

export const ZONE_ORDER = ORDER;
