import { PHYSICS, PLAYER_SIZE } from './constants';
import type { Rect } from './geometry';
import { between, createRng, type Rng } from './rng';

export type BlockKind = 'ground' | 'ledge' | 'pillar' | 'summit';

export interface Block extends Rect {
  kind: BlockKind;
}

export type ZoneKind = 'foothills' | 'cliff' | 'ridge' | 'couloir' | 'summit';

export interface Zone {
  kind: ZoneKind;
  label: string;
  top: number;
  bottom: number;
}

export interface Lane {
  x: number;
  w: number;
}

export interface Level {
  seed: number;
  width: number;
  height: number;
  blocks: Block[];
  zones: Zone[];
  spawn: { x: number; y: number };
  summit: Block;
  avalancheLanes: Lane[];
}

export const LEVEL_WIDTH = 540;
export const LEVEL_HEIGHT = 5400;
export const LEDGE_THICKNESS = 12;
const GROUND_HEIGHT = 40;
const MARGIN = 16;
const SUMMIT_LINE = 300;

/**
 * Bornes qui garantissent qu'une montagne générée reste grimpable : l'écart vertical tient
 * sous la hauteur de saut (112 px) et laisse toujours la tête passer sous le rebord suivant.
 */
export const STEP_LIMITS = {
  minRise: 56,
  maxRise: 76,
  minGap: 24,
  maxGap: 84,
  minPillar: 150,
  pillarWidth: [44, 64] as const,
} as const;

interface ZoneStyle {
  kind: ZoneKind;
  label: string;
  from: number;
  ledgeWidth: [number, number];
  pillarChance: number;
  maxPillar: number;
}

const ZONE_STYLES: ZoneStyle[] = [
  { kind: 'foothills', label: 'Les Contreforts', from: 0, ledgeWidth: [110, 170], pillarChance: 0.1, maxPillar: 200 },
  { kind: 'cliff', label: 'La Grande Falaise', from: 0.17, ledgeWidth: [80, 130], pillarChance: 0.65, maxPillar: 330 },
  { kind: 'ridge', label: "L'Arête du Vent", from: 0.42, ledgeWidth: [64, 104], pillarChance: 0.12, maxPillar: 200 },
  { kind: 'couloir', label: 'Le Couloir des Avalanches', from: 0.66, ledgeWidth: [80, 130], pillarChance: 0.35, maxPillar: 260 },
  { kind: 'summit', label: 'Le Sommet', from: 0.9, ledgeWidth: [120, 170], pillarChance: 0, maxPillar: 0 },
];

const altitudeRatio = (y: number) => (LEVEL_HEIGHT - y) / LEVEL_HEIGHT;

function styleAt(y: number): ZoneStyle {
  const ratio = altitudeRatio(y);
  return [...ZONE_STYLES].reverse().find(style => ratio >= style.from) ?? ZONE_STYLES[0];
}

function buildZones(): Zone[] {
  return ZONE_STYLES.map((style, i) => {
    const next = ZONE_STYLES[i + 1];
    return {
      kind: style.kind,
      label: style.label,
      top: next ? Math.round(LEVEL_HEIGHT * (1 - next.from)) : 0,
      bottom: Math.round(LEVEL_HEIGHT * (1 - style.from)),
    };
  });
}

interface Foothold {
  x: number;
  top: number;
  w: number;
  arrivedFrom: -1 | 1 | 0;
}

function roomOn(side: -1 | 1, from: Foothold) {
  return side === 1 ? LEVEL_WIDTH - MARGIN - (from.x + from.w) : from.x - MARGIN;
}

function placeLedge(rng: Rng, from: Foothold, kind: BlockKind, forcedSide: -1 | 1 | null): Block {
  const style = styleAt(from.top);
  const rise = between(rng, STEP_LIMITS.minRise, STEP_LIMITS.maxRise);
  const preferred: -1 | 1 = forcedSide ?? (rng() < 0.5 ? -1 : 1);
  const minWidth = kind === 'summit' ? 120 : style.ledgeWidth[0];
  const side: -1 | 1 = roomOn(preferred, from) >= STEP_LIMITS.minGap + minWidth ? preferred : preferred === 1 ? -1 : 1;
  const room = roomOn(side, from);
  const gap = Math.min(between(rng, STEP_LIMITS.minGap, STEP_LIMITS.maxGap), room - minWidth);
  const w = Math.min(kind === 'summit' ? 170 : between(rng, ...style.ledgeWidth), room - gap);
  const x = side === 1 ? from.x + from.w + gap : from.x - gap - w;
  return { kind, x: Math.round(x), y: Math.round(from.top - rise), w: Math.round(w), h: LEDGE_THICKNESS };
}

function placePillar(rng: Rng, from: Foothold): Block | null {
  const style = styleAt(from.top);
  if (from.arrivedFrom === 0 || rng() >= style.pillarChance) return null;
  const side = from.arrivedFrom;
  const w = between(rng, ...STEP_LIMITS.pillarWidth);
  if (roomOn(side, from) < w + STEP_LIMITS.minGap + style.ledgeWidth[0]) return null;
  const wanted = Math.round(between(rng, STEP_LIMITS.minPillar, style.maxPillar));
  const height = Math.min(wanted, styleAt(from.top - wanted).maxPillar);
  if (height < STEP_LIMITS.minPillar || from.top - height < SUMMIT_LINE + STEP_LIMITS.maxRise) return null;
  const x = side === 1 ? from.x + from.w : from.x - w;
  return { kind: 'pillar', x: Math.round(x), y: from.top - height, w: Math.round(w), h: height + LEDGE_THICKNESS };
}

function buildLanes(rng: Rng): Lane[] {
  const slot = (LEVEL_WIDTH - 2 * MARGIN) / 3;
  return [0, 1, 2].map(i => {
    const w = Math.round(between(rng, 110, 130));
    return { x: Math.round(MARGIN + i * slot + between(rng, 0, slot - w)), w };
  });
}

export function generateLevel(seed: number): Level {
  const rng = createRng(seed);
  const ground: Block = { kind: 'ground', x: 0, y: LEVEL_HEIGHT - GROUND_HEIGHT, w: LEVEL_WIDTH, h: GROUND_HEIGHT };
  const blocks: Block[] = [ground];
  const start = Math.round(LEVEL_WIDTH / 2 - 60);
  let foothold: Foothold = { x: start, top: ground.y, w: 120, arrivedFrom: 0 };
  let forcedSide: -1 | 1 | null = null;

  while (foothold.top - STEP_LIMITS.maxRise > SUMMIT_LINE) {
    const pillar = placePillar(rng, foothold);
    if (pillar) {
      blocks.push(pillar);
      forcedSide = foothold.arrivedFrom === 0 ? null : foothold.arrivedFrom;
      foothold = { x: pillar.x, top: pillar.y, w: pillar.w, arrivedFrom: forcedSide ?? 0 };
      continue;
    }
    const ledge = placeLedge(rng, foothold, 'ledge', forcedSide);
    blocks.push(ledge);
    forcedSide = null;
    foothold = { x: ledge.x, top: ledge.y, w: ledge.w, arrivedFrom: ledge.x > foothold.x ? 1 : -1 };
  }

  const summit = placeLedge(rng, foothold, 'summit', forcedSide);
  blocks.push(summit);

  return {
    seed,
    width: LEVEL_WIDTH,
    height: LEVEL_HEIGHT,
    blocks,
    zones: buildZones(),
    spawn: { x: LEVEL_WIDTH / 2 - PLAYER_SIZE.w / 2, y: ground.y - PLAYER_SIZE.h },
    summit,
    avalancheLanes: buildLanes(rng),
  };
}

export function zoneAt(level: Level, y: number): Zone {
  return level.zones.find(zone => y >= zone.top && y < zone.bottom) ?? level.zones[y < 0 ? level.zones.length - 1 : 0];
}

const levels = new Map<number, Level>();

export function levelForSeed(seed: number): Level {
  let level = levels.get(seed);
  if (!level) {
    level = generateLevel(seed);
    levels.set(seed, level);
  }
  return level;
}

/** Aucune trajectoire ne monte plus vite que la phase ascendante d'un saut enchaîné sans jamais toucher le sol. */
export function minimumRunMs(level: Level): number {
  const climb = level.spawn.y - level.summit.y;
  return Math.floor((climb / (PHYSICS.jumpVelocity / 2)) * 1000);
}
