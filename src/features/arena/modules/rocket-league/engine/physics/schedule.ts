import type { KickoffGameReplay, KickoffGoalStyle, KickoffSide } from '../../rocket-league.types';
import { other } from '../match-log';

export interface ScheduledGoal {
  t: number;
  side: KickoffSide;
  style: KickoffGoalStyle;
  regulation: boolean;
}

const GOAL_LEAD = 8;

export class GoalSchedule {
  private readonly pending: ScheduledGoal[];

  readonly regulation: number;

  constructor(draw: Pick<KickoffGameReplay, 'events' | 'regulation'>) {
    this.regulation = draw.regulation;
    const overtime = draw.events.findIndex(event => event.kind === 'overtime');
    this.pending = draw.events.flatMap((event, index) =>
      event.kind === 'goal' && event.side ? [{ t: event.t, side: event.side, style: event.style ?? 'frappe', regulation: overtime < 0 || index < overtime }] : [],
    );
  }

  get next(): ScheduledGoal | null {
    return this.pending[0] ?? null;
  }

  due(t: number): ScheduledGoal | null {
    const goal = this.next;
    return goal && (t >= goal.t - GOAL_LEAD || t >= this.regulation) ? goal : null;
  }

  regulationPending(): boolean {
    return this.pending.some(goal => goal.regulation);
  }

  settle(scorer: KickoffSide, t: number, regulation: boolean): KickoffGoalStyle {
    const index = this.pending.findIndex(goal => goal.side === scorer && goal.regulation === regulation);
    if (index >= 0) return this.pending.splice(index, 1)[0].style;
    this.pending.unshift({ t, side: other(scorer), style: 'frappe', regulation });
    return 'frappe';
  }
}
