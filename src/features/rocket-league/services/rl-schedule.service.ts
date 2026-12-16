import { PrimeApi, RlConfigStore, RlLogger, RlTournamentStore, ScheduleSyncOutcome } from '../rocket-league.types';
import { FALLBACK_HORIZON_S, FALLBACK_OFFSET_S, SCHEDULE_FETCH_INTERVAL_S, SCHEDULE_REGION } from '../rocket-league.constants';
import { estimateFromPreviousWeek, slotsFromSchedule } from './schedule.rules';
import { describePrimeError } from './prime.client';

export interface ScheduleServiceDeps {
  prime: PrimeApi | null;
  token: string | null;
  config: RlConfigStore;
  tournaments: RlTournamentStore;
  log: RlLogger;
  now: () => Date;
}

export class RlScheduleService {
  constructor(private readonly deps: ScheduleServiceDeps) {}

  private nowS(): number {
    return Math.floor(this.deps.now().getTime() / 1000);
  }

  async syncIfDue(): Promise<ScheduleSyncOutcome> {
    const { prime, config } = this.deps;
    if (!prime) return 'no-token';
    if (!(await config.get()).enabled) return 'disabled';

    const nowS = this.nowS();
    if (!(await config.claimScheduleFetch(nowS, SCHEDULE_FETCH_INTERVAL_S))) return 'not-due';

    try {
      const slots = slotsFromSchedule(await prime.getSchedule(SCHEDULE_REGION));
      if (slots.length === 0) throw new Error('Grille vide');
      await this.deps.tournaments.upsertObserved(slots);
      await this.deps.tournaments.deleteUnconfirmedEstimates(
        slots[0].startTime, slots[slots.length - 1].startTime, slots.map((slot) => slot.key),
      );
      await config.saveScheduleStatus({ at: nowS, outcome: 'synced', error: null, estimatedAdded: 0 });
      return 'synced';
    } catch (error) {
      const reason = describePrimeError(error, this.deps.token);
      const estimatedAdded = await this.applyFallback(nowS);
      await config.saveScheduleStatus({ at: nowS, outcome: 'fallback', error: reason, estimatedAdded });
      this.deps.log('warning', 'Planning RL indisponible',
        `Prime n'a pas fourni la grille des tournois (${reason}). ${estimatedAdded} créneau(x) estimé(s) d'après la semaine dernière.`);
      return 'fallback';
    }
  }

  private async applyFallback(nowS: number): Promise<number> {
    const window = { fromS: nowS, toS: nowS + FALLBACK_HORIZON_S };
    const [lastWeek, coverageEnd] = await Promise.all([
      this.deps.tournaments.findBetween(window.fromS - FALLBACK_OFFSET_S, window.toS - FALLBACK_OFFSET_S, { estimated: false }),
      this.deps.tournaments.observedCoverageEnd(),
    ]);
    const estimates = estimateFromPreviousWeek(lastWeek, window, coverageEnd);
    return estimates.length ? this.deps.tournaments.insertEstimated(estimates) : 0;
  }
}
