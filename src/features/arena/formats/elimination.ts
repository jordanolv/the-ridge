import type { ArenaMatch, EliminationPhase, Seeded, SlotSource, Stage } from './format.types';

type EliminationStage = Extract<Stage, 'upper' | 'lower' | 'final'>;

type Ref = { kind: 'seed'; seed: number } | { kind: 'bye' } | { kind: 'match'; key: string; take: SlotSource['take'] };

interface Draft {
  key: string;
  stage: EliminationStage;
  round: number;
  slot: number;
  sides: [Ref, Ref];
}

const BYE: Ref = { kind: 'bye' };
const winnerOf = (key: string): Ref => ({ kind: 'match', key, take: 'winner' });
const loserOf = (key: string): Ref => ({ kind: 'match', key, take: 'loser' });

export const GRAND_FINAL_ID = 'gf';
export const GRAND_FINAL_RESET_ID = 'gf-reset';

export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const next = order.length * 2 + 1;
    order = order.flatMap(seed => [seed, next - seed]);
  }
  return order;
}

export const bracketSize = (entrants: number) => 2 ** Math.ceil(Math.log2(Math.max(2, entrants)));

function inPairs<T>(items: readonly T[]): [T, T][] {
  return Array.from({ length: items.length / 2 }, (_, index) => [items[index * 2], items[index * 2 + 1]]);
}

class DraftBook {
  readonly drafts: Draft[] = [];

  add(stage: EliminationStage, round: number, slot: number, sides: [Ref, Ref]): string {
    const key = `${stage}:${round}:${slot}`;
    this.drafts.push({ key, stage, round, slot, sides });
    return key;
  }
}

function openingRound(book: DraftBook, entrants: number): string[] {
  const size = bracketSize(entrants);
  const order = seedOrder(size);
  const seed = (position: number): Ref => (order[position] <= entrants ? { kind: 'seed', seed: order[position] } : BYE);
  return Array.from({ length: size / 2 }, (_, slot) => book.add('upper', 0, slot, [seed(slot * 2), seed(slot * 2 + 1)]));
}

function upperBracket(book: DraftBook, entrants: number): string[][] {
  const upper = [openingRound(book, entrants)];
  for (let round = 1; upper[round - 1].length > 1; round++) {
    upper.push(inPairs(upper[round - 1]).map(([left, right], slot) => book.add('upper', round, slot, [winnerOf(left), winnerOf(right)])));
  }
  return upper;
}

function doubleElimination(book: DraftBook, entrants: number, grandFinalReset: boolean): void {
  const upper = upperBracket(book, entrants);
  const depth = upper.length;
  const lower: string[][] = [];
  const lowerRounds = 2 * (depth - 1);
  for (let round = 0; round < lowerRounds; round++) {
    let sources: [Ref, Ref][];
    if (round === 0) {
      sources = inPairs(upper[0].map(loserOf));
    } else if (round % 2 === 1) {
      const dropped = upper[(round + 1) / 2].map(loserOf).reverse();
      sources = lower[round - 1].map((key, index) => [dropped[index], winnerOf(key)]);
    } else {
      sources = inPairs(lower[round - 1].map(winnerOf));
    }
    lower.push(sources.map((sides, slot) => book.add('lower', round, slot, sides)));
  }
  const grandFinal = book.add('final', 0, 0, [winnerOf(upper[depth - 1][0]), winnerOf(lower[lowerRounds - 1][0])]);
  if (grandFinalReset) book.add('final', 1, 0, [{ kind: 'match', key: grandFinal, take: 'played' }, { kind: 'match', key: grandFinal, take: 'played' }]);
}

interface Outcome {
  winner: Ref;
  loser: Ref;
}

function collapseByes(drafts: readonly Draft[]): Draft[] {
  const removed = new Map<string, Outcome>();
  const resolve = (ref: Ref): Ref => {
    if (ref.kind !== 'match') return ref;
    const outcome = removed.get(ref.key);
    if (!outcome) return ref;
    return ref.take === 'loser' ? outcome.loser : outcome.winner;
  };
  const kept: Draft[] = [];
  for (const draft of drafts) {
    const sides: [Ref, Ref] = [resolve(draft.sides[0]), resolve(draft.sides[1])];
    const [left, right] = sides;
    if (left.kind === 'bye' || right.kind === 'bye') {
      removed.set(draft.key, { winner: left.kind === 'bye' ? right : left, loser: BYE });
      continue;
    }
    kept.push({ ...draft, sides });
  }
  return renumber(kept);
}

function renumber(drafts: readonly Draft[]): Draft[] {
  const rounds = new Map<EliminationStage, number[]>();
  for (const draft of drafts) rounds.set(draft.stage, [...new Set([...(rounds.get(draft.stage) ?? []), draft.round])]);
  const slots = new Map<string, number>();
  return drafts.map(draft => {
    const round = rounds.get(draft.stage)!.sort((left, right) => left - right).indexOf(draft.round);
    const roundKey = `${draft.stage}:${round}`;
    const slot = slots.get(roundKey) ?? 0;
    slots.set(roundKey, slot + 1);
    return { ...draft, round, slot };
  });
}

export function eliminationMatchId(kind: EliminationPhase['kind'], stage: EliminationStage, round: number, slot: number): string {
  if (stage === 'final') return round === 0 ? GRAND_FINAL_ID : GRAND_FINAL_RESET_ID;
  if (kind === 'single-elimination') return `r${round}m${slot}`;
  return `${stage[0]}${round}m${slot}`;
}

export interface EliminationInput {
  phaseIndex: number;
  phase: EliminationPhase;
  entrants: number;
  firstStep: number;
}

export function buildElimination({ phaseIndex, phase, entrants, firstStep }: EliminationInput): ArenaMatch[] {
  const book = new DraftBook();
  if (phase.kind === 'single-elimination') upperBracket(book, entrants);
  else doubleElimination(book, entrants, phase.grandFinalReset);
  const drafts = collapseByes(book.drafts);

  const ids = new Map(drafts.map(draft => [draft.key, eliminationMatchId(phase.kind, draft.stage, draft.round, draft.slot)]));
  const steps = new Map<string, number>();
  const lastUpperRound = Math.max(...drafts.filter(draft => draft.stage === 'upper').map(draft => draft.round));

  return drafts.map(draft => {
    const feeders = draft.sides.flatMap(ref => (ref.kind === 'match' ? [steps.get(ref.key)!] : []));
    const step = Math.max(-1, ...feeders) + 1;
    steps.set(draft.key, step);
    const source = (ref: Ref): SlotSource | null => (ref.kind === 'match' ? { match: ids.get(ref.key)!, take: ref.take } : null);
    const seed = (ref: Ref): number | null => (ref.kind === 'seed' ? ref.seed : null);
    const isSingleFinal = phase.kind === 'single-elimination' && draft.round === lastUpperRound;
    return {
      id: ids.get(draft.key)!,
      phase: phaseIndex,
      stage: draft.stage,
      round: draft.round,
      slot: draft.slot,
      step: firstStep + step,
      bestOf: isSingleFinal ? phase.finalBestOf : phase.bestOf,
      seeds: [seed(draft.sides[0]), seed(draft.sides[1])],
      a: null,
      b: null,
      from: [source(draft.sides[0]), source(draft.sides[1])],
      wins: null,
      winner: null,
      games: [],
    };
  });
}

export function seedElimination(matches: readonly ArenaMatch[], phaseIndex: number, ranked: readonly Seeded[]): ArenaMatch[] {
  return matches.map(match => {
    if (match.phase !== phaseIndex || !match.seeds?.some(seed => seed !== null)) return match;
    const fill = (index: 0 | 1) => {
      const seed = match.seeds![index];
      const entrant = seed === null ? undefined : ranked[seed - 1];
      if (!entrant) return { id: index === 0 ? match.a : match.b, from: match.from[index] };
      const from: SlotSource | null = entrant.lastMatch ? { match: entrant.lastMatch, take: 'played' } : null;
      return { id: entrant.id, from };
    };
    const a = fill(0);
    const b = fill(1);
    return { ...match, a: a.id, b: b.id, from: [a.from, b.from] };
  });
}

export function isGrandFinalReset(match: Pick<ArenaMatch, 'stage' | 'round'>): boolean {
  return match.stage === 'final' && match.round === 1;
}

export function winnerId(match: ArenaMatch): string | null {
  if (!match.winner) return null;
  return match.winner === 'a' ? match.a : match.b;
}

export function loserId(match: ArenaMatch): string | null {
  if (!match.winner || match.bye) return null;
  return match.winner === 'a' ? match.b : match.a;
}

export function decisiveFinal(matches: readonly ArenaMatch[]): ArenaMatch | undefined {
  const reset = matches.find(isGrandFinalReset);
  if (reset?.winner || reset?.a) return reset;
  const grandFinal = matches.find(match => match.stage === 'final' && match.round === 0);
  if (grandFinal) return grandFinal;
  const upper = matches.filter(match => match.stage === 'upper');
  const lastRound = Math.max(...upper.map(match => match.round));
  return upper.find(match => match.round === lastRound);
}

export function semifinalMatches(matches: readonly ArenaMatch[]): ArenaMatch[] {
  const lower = matches.filter(match => match.stage === 'lower');
  if (lower.length > 0) {
    const last = Math.max(...lower.map(match => match.round));
    return lower.filter(match => match.round >= last - 1).sort((left, right) => right.round - left.round);
  }
  const upper = matches.filter(match => match.stage === 'upper');
  const lastRound = Math.max(...upper.map(match => match.round));
  return upper.filter(match => match.round === lastRound - 1);
}
