import type { KickoffCarBody, KickoffEvent, KickoffGameReplay, KickoffGameStats, KickoffGoalStyle, KickoffKeyframe, KickoffSide, KickoffStats } from '../rocket-league.types';
import { commentary, endCommentary, goalCommentary } from './commentary';
import { FORCED_FINISH_FACTOR, OPEN_PLAY, REGULATION_SECONDS, type PlayContext } from './odds';
import type { Rng } from '../../../rng';

export interface EnginePlayer {
  name: string;
  stats: KickoffStats;
  car?: { body: KickoffCarBody };
}

const POINTS = { goal: 100, save: 50, shot: 20, demo: 25 } as const;
const STAT_KEYS = { goal: 'goals', save: 'saves', shot: 'shots', demo: 'demos' } as const;

export const other = (side: KickoffSide): KickoffSide => (side === 'a' ? 'b' : 'a');
export const attackDirection = (side: KickoffSide) => (side === 'a' ? 1 : -1);

const emptyStats = (): KickoffGameStats => ({ goals: 0, shots: 0, saves: 0, demos: 0, kickoffsWon: 0, score: 0 });

export interface PlayResult {
  next: KickoffSide;
  context: PlayContext;
  goal: boolean;
}

export abstract class MatchLog {
  t = 0;
  readonly score: [number, number] = [0, 0];
  readonly keyframes: KickoffKeyframe[] = [];
  readonly events: KickoffEvent[] = [];
  readonly stats: Record<KickoffSide, KickoffGameStats> = { a: emptyStats(), b: emptyStats() };

  constructor(
    readonly rng: Rng,
    readonly flair: Rng,
    readonly players: Record<KickoffSide, EnginePlayer>,
    readonly regulation = REGULATION_SECONDS,
  ) {}

  get overtime(): boolean {
    return this.t >= this.regulation;
  }

  get decided(): boolean {
    return this.overtime && this.score[0] !== this.score[1];
  }

  say(kind: Parameters<typeof commentary>[0], side: KickoffSide): void {
    const text = commentary(kind, this.rng, this.players[side].name, this.players[other(side)].name);
    this.events.push({ t: this.t, kind, side, text });
  }

  credit(side: KickoffSide, stat: keyof typeof POINTS): void {
    this.stats[side][STAT_KEYS[stat]] += 1;
    this.stats[side].score += POINTS[stat];
  }

  recordGoal(scorer: KickoffSide, style: KickoffGoalStyle): void {
    this.score[scorer === 'a' ? 0 : 1] += 1;
    this.credit(scorer, 'goal');
    this.events.push({
      t: this.t,
      kind: 'goal',
      side: scorer,
      style,
      score: [this.score[0], this.score[1]],
      text: goalCommentary(this.rng, this.players[scorer].name, style, this.overtime),
    });
  }

  abstract kickoff(): KickoffSide;
  abstract play(attacker: KickoffSide, context: PlayContext): PlayResult;
  abstract forcedGoal(attacker: KickoffSide): void;
}

export function runMatch(game: MatchLog, index: number, seed: number, extra: Partial<KickoffGameReplay> = {}): KickoffGameReplay {
  let overtimeAnnounced = false;
  let attacker = game.kickoff();
  let context: PlayContext = { ...OPEN_PLAY, fromKickoff: true };

  while (true) {
    if (game.decided) break;
    if (game.overtime && !overtimeAnnounced) {
      overtimeAnnounced = true;
      game.events.push({ t: game.t, kind: 'overtime', text: commentary('overtime', game.rng, '', '') });
    }
    if (game.t >= game.regulation * FORCED_FINISH_FACTOR) {
      game.forcedGoal(attacker);
      break;
    }

    const result = game.play(attacker, context);
    if (result.goal) {
      if (game.decided) break;
      attacker = game.kickoff();
      context = { ...OPEN_PLAY, fromKickoff: true };
    } else {
      attacker = result.next;
      context = result.context;
    }
  }

  const score: [number, number] = [game.score[0], game.score[1]];
  const winner: KickoffSide = score[0] > score[1] ? 'a' : 'b';
  game.events.push({ t: game.t, kind: 'end', side: winner, score, text: endCommentary(game.players[winner].name, score, overtimeAnnounced) });

  return {
    index,
    seed,
    duration: game.t,
    regulation: game.regulation,
    overtime: overtimeAnnounced,
    score,
    keyframes: game.keyframes,
    events: game.events,
    stats: game.stats,
    ...extra,
  };
}
