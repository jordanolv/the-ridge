import { WALL_MARGIN, WALL_WIDTH, WIND, type HoldKind } from './constants';
import type { AscensionCourse, CourseShape } from './courses';
import { assignKeys, type HoldKey } from './keys';
import { between, createRng, type Rng } from './rng';

export type ZoneId = 'forest' | 'rock' | 'ice' | 'summit';

export interface Zone {
  id: ZoneId;
  name: string;
  from: number;
  to: number;
}

export interface Hold {
  id: number;
  x: number;
  y: number;
  kind: HoldKind;
  key: HoldKey;
}

export interface Ledge {
  id: number;
  x1: number;
  x2: number;
  y: number;
  /** Numéro du relais (point de reprise après une chute), -1 pour une simple vire. */
  relay: number;
  summit: boolean;
  key: HoldKey;
}

export type FeatureKind = 'overhang' | 'chimney' | 'crack' | 'gap';

export interface Feature {
  kind: FeatureKind;
  x1: number;
  x2: number;
  y1: number;
  y2: number;
}

/** y monte : 0 est le pied de la voie, `height` le sommet. */
export interface Level {
  seed: number;
  width: number;
  height: number;
  holds: Hold[];
  ledges: Ledge[];
  features: Feature[];
  zones: Zone[];
  relays: number;
  windFrom: number;
  summit: Ledge;
}

const ZONES: readonly { id: ZoneId; name: string; until: number }[] = [
  { id: 'forest', name: 'Forêt des mélèzes', until: 0.24 },
  { id: 'rock', name: 'Grandes dalles', until: 0.56 },
  { id: 'ice', name: 'Goulotte de glace', until: 0.88 },
  { id: 'summit', name: 'Arête sommitale', until: 1 },
];

const HOLD_MIX: Record<ZoneId, readonly [HoldKind, number][]> = {
  forest: [['jug', 0.6], ['crimp', 0.4]],
  rock: [['crimp', 0.45], ['jug', 0.2], ['sloper', 0.35]],
  ice: [['ice', 0.65], ['jug', 0.15], ['sloper', 0.2]],
  summit: [['ice', 0.4], ['crimp', 0.3], ['jug', 0.3]],
};

const OVERHANG_MIX: readonly [HoldKind, number][] = [['crimp', 0.6], ['jug', 0.15], ['sloper', 0.25]];

const MIN_X = WALL_MARGIN + 16;
const MAX_X = WALL_WIDTH - WALL_MARGIN - 16;
const CHIMNEY_HALF = 22;
const GAP = [94, 106] as const;
const FIRST_HOLD_ABOVE_LEDGE = [62, 92] as const;
const LEDGE_ABOVE_LAST_HOLD = [34, 54] as const;

type Section = 'plain' | 'overhang' | 'chimney' | 'gap' | 'traverse';

const clampX = (x: number) => Math.max(MIN_X, Math.min(MAX_X, x));

function pick<T>(rng: Rng, weighted: readonly (readonly [T, number])[]): T {
  const total = weighted.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = rng() * total;
  for (const [value, weight] of weighted) {
    roll -= weight;
    if (roll < 0) return value;
  }
  return weighted[weighted.length - 1][0];
}

type DraftHold = Omit<Hold, 'key'> & { jete: boolean };
type DraftLedge = Omit<Ledge, 'key'>;

class Builder {
  readonly holds: DraftHold[] = [];
  readonly ledges: DraftLedge[] = [];
  readonly features: Feature[] = [];
  x = WALL_WIDTH / 2;
  y = 0;
  relays = 0;

  constructor(readonly rng: Rng, readonly shape: CourseShape, readonly targetHeight: number) {}

  zoneAt(y: number): ZoneId {
    const fraction = y / this.targetHeight;
    return (ZONES.find(zone => fraction < zone.until) ?? ZONES[ZONES.length - 1]).id;
  }

  hold(x: number, y: number, kind: HoldKind = pick(this.rng, HOLD_MIX[this.zoneAt(y)])): DraftHold {
    const hold = { id: this.holds.length, x, y, kind, jete: false };
    this.holds.push(hold);
    this.x = x;
    this.y = y;
    return hold;
  }

  ledge(x1: number, x2: number, y: number, relay: boolean, summit = false): DraftLedge {
    const ledge = { id: this.ledges.length, x1, x2, y, relay: relay ? this.relays++ : -1, summit };
    this.ledges.push(ledge);
    this.y = y;
    return ledge;
  }

  step(): { dx: number; dy: number } {
    const dy = between(this.rng, this.shape.spacing[0], this.shape.spacing[1]);
    return { dx: between(this.rng, -0.55, 0.55) * dy, dy };
  }

  firstHoldFrom(ledge: DraftLedge): void {
    const x = clampX(between(this.rng, Math.max(ledge.x1, MIN_X), Math.min(ledge.x2, MAX_X)));
    this.hold(x, ledge.y + between(this.rng, FIRST_HOLD_ABOVE_LEDGE[0], FIRST_HOLD_ABOVE_LEDGE[1]), 'jug');
  }

  plain(count: number, mix?: readonly [HoldKind, number][]): void {
    for (let i = 0; i < count; i++) {
      const { dx, dy } = this.step();
      const from = { x: this.x, y: this.y };
      this.hold(clampX(this.x + dx), this.y + dy, mix ? pick(this.rng, mix) : undefined);
      if (this.rng() < this.shape.extraHolds) this.extraNear(from);
    }
  }

  extraNear(from: { x: number; y: number }): void {
    const side = this.rng() < 0.5 ? -1 : 1;
    const x = clampX(from.x + side * between(this.rng, 32, 52));
    if (Math.abs(x - from.x) < 28) return;
    const spine = { x: this.x, y: this.y };
    this.holds.push({ id: this.holds.length, x, y: from.y + between(this.rng, -12, 20), kind: pick(this.rng, HOLD_MIX[this.zoneAt(from.y)]), jete: false });
    this.x = spine.x;
    this.y = spine.y;
  }

  overhang(): void {
    this.restBefore();
    const y1 = this.y;
    const left = this.x;
    this.plain(4 + Math.floor(this.rng() * 3), OVERHANG_MIX);
    this.features.push({ kind: 'overhang', x1: clampX(Math.min(left, this.x) - 70), x2: clampX(Math.max(left, this.x) + 70), y1: y1 + 20, y2: this.y + 10 });
  }

  chimney(): void {
    const center = Math.max(MIN_X + CHIMNEY_HALF, Math.min(MAX_X - CHIMNEY_HALF, this.x));
    let side = this.x <= center ? -1 : 1;
    const y1 = this.y;
    const count = 4 + Math.floor(this.rng() * 4);
    for (let i = 0; i < count; i++) {
      this.hold(center + side * CHIMNEY_HALF, this.y + between(this.rng, 40, 50), this.rng() < 0.6 ? 'crimp' : 'jug');
      side = -side;
    }
    this.features.push({ kind: 'chimney', x1: center - CHIMNEY_HALF - 16, x2: center + CHIMNEY_HALF + 16, y1: y1 + 10, y2: this.y + 30 });
  }

  restBefore(): void {
    const last = this.holds.at(-1);
    if (last) last.kind = 'jug';
  }

  gap(): void {
    this.restBefore();
    const y1 = this.y;
    this.hold(clampX(this.x + between(this.rng, -18, 18)), this.y + between(this.rng, GAP[0], GAP[1]), 'jug').jete = true;
    this.features.push({ kind: 'gap', x1: this.x - 20, x2: this.x + 20, y1, y2: this.y });
  }

  traverse(): void {
    const direction = this.x < WALL_WIDTH / 2 ? 1 : -1;
    const y1 = this.y;
    const x1 = this.x;
    const count = 3 + Math.floor(this.rng() * 2);
    for (let i = 0; i < count; i++) {
      const x = this.x + direction * between(this.rng, 44, 56);
      if (x < MIN_X || x > MAX_X) break;
      this.hold(x, this.y + between(this.rng, -6, 12));
    }
    this.features.push({ kind: 'crack', x1: Math.min(x1, this.x) - 10, x2: Math.max(x1, this.x) + 10, y1: y1 - 8, y2: this.y + 8 });
  }

  section(first: boolean): Section {
    if (first) return 'plain';
    const zone = this.zoneAt(this.y);
    const { overhang, chimney, gap, traverse } = this.shape;
    const options: [Section, number][] = [
      ['plain', 1 - overhang - chimney - gap - traverse],
      ['overhang', zone === 'forest' ? 0 : overhang],
      ['chimney', zone === 'rock' || zone === 'ice' ? chimney : chimney / 3],
      ['gap', gap],
      ['traverse', traverse],
    ];
    return pick(this.rng, options);
  }

  run(section: Section): void {
    if (section === 'overhang') this.overhang();
    else if (section === 'chimney') this.chimney();
    else if (section === 'gap') this.gap();
    else if (section === 'traverse') this.traverse();
    else this.plain(3 + Math.floor(this.rng() * 4));
  }

  ledgeAbove(relay: boolean, summit = false): DraftLedge {
    const y = this.y + between(this.rng, LEDGE_ABOVE_LAST_HOLD[0], LEDGE_ABOVE_LAST_HOLD[1]);
    const half = summit ? 70 : between(this.rng, 40, 84);
    const x1 = Math.max(WALL_MARGIN, this.x - half);
    const x2 = Math.min(WALL_WIDTH - WALL_MARGIN, this.x + half);
    return this.ledge(x1, x2, y, relay, summit);
  }
}

export function generateLevel(seed: number, shape: CourseShape): Level {
  const rng = createRng(seed);
  const builder = new Builder(rng, shape, shape.height);
  let ledge = builder.ledge(0, WALL_WIDTH, 0, true);

  while (builder.y < shape.height - 260) {
    const pitchTop = Math.min(builder.y + between(rng, shape.pitch[0], shape.pitch[1]), shape.height - 160);
    builder.firstHoldFrom(ledge);
    let first = true;
    while (builder.y < pitchTop - shape.spacing[1]) {
      builder.run(builder.section(first));
      first = false;
    }
    if (builder.section(false) === 'gap') builder.gap();
    else builder.plain(1);
    ledge = builder.ledgeAbove(builder.zoneAt(builder.y) !== 'forest' || rng() < 0.7);
  }

  builder.firstHoldFrom(ledge);
  builder.plain(3, HOLD_MIX.summit);
  const summit = builder.ledgeAbove(false, true);
  const height = summit.y;

  const drafts = [...builder.holds].sort((a, b) => a.y - b.y || a.x - b.x);
  const { holds, ledges } = withKeys(seed, drafts, builder.ledges);
  const zones = ZONES.map((zone, i) => ({ id: zone.id, name: zone.name, from: i === 0 ? -Infinity : ZONES[i - 1].until * height, to: zone.until === 1 ? Infinity : zone.until * height }));

  return {
    seed,
    width: WALL_WIDTH,
    height,
    holds,
    ledges,
    features: builder.features,
    zones,
    relays: builder.relays,
    windFrom: WIND.fromHeight * height,
    summit: ledges[summit.id],
  };
}

/** `holds` doit être trié par hauteur : l'indice devient l'identifiant. */
export function withKeys(seed: number, holds: readonly (Omit<Hold, 'id' | 'key'> & { jete?: boolean })[], ledges: readonly DraftLedge[]): { holds: Hold[]; ledges: Ledge[] } {
  const spots = [...holds.map(hold => ({ x1: hold.x, x2: hold.x, y: hold.y, jete: hold.jete === true })), ...ledges.map(ledge => ({ x1: ledge.x1, x2: ledge.x2, y: ledge.y, jete: false }))];
  const keys = assignKeys(seed, spots);
  return {
    holds: holds.map((hold, id) => ({ id, x: hold.x, y: hold.y, kind: hold.kind, key: keys[id] })),
    ledges: ledges.map((ledge, i) => ({ ...ledge, key: keys[holds.length + i] })),
  };
}

const levels = new Map<string, Level>();

export function levelFor(course: AscensionCourse): Level {
  let level = levels.get(course.id);
  if (!level) {
    level = generateLevel(course.seed, course.shape);
    levels.set(course.id, level);
  }
  return level;
}

export function zoneAt(level: Level, y: number): Zone {
  return level.zones.find(zone => y < zone.to) ?? level.zones[level.zones.length - 1];
}

/** Indice de la première prise dont y ≥ `y` (les prises sont triées par hauteur). */
export function firstHoldAbove(holds: readonly Hold[], y: number): number {
  let lo = 0;
  let hi = holds.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (holds[mid].y < y) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export const featureAt = (level: Level, kind: FeatureKind, x: number, y: number) =>
  level.features.some(f => f.kind === kind && x >= f.x1 && x <= f.x2 && y >= f.y1 && y <= f.y2);
