import type {
  ArenaAnnouncement,
  ArenaAnnouncer,
  ArenaAward,
  ArenaEditionRecord,
  ArenaEditionStore,
  ArenaLaunchLedger,
  ArenaPlacement,
  ArenaPrizeGranter,
  ArenaSettingsStore,
  PlayedGame,
} from '../arena.ports';
import { rewardsTotal } from '../arena.rules';
import type { ArenaLaunchInput } from '../arena.types';
import type { ArenaDiscipline } from '../discipline';
import { plannedStepCount, planFormat } from '../formats/phases';
import { drawFormat, placements, resolvingStep, type PlaySeries } from '../formats/tournament';
import { createRng, hashSeed, shuffled } from '../rng';
import { parisDayAt, stepSchedule } from '../schedule';
import { runYielding } from '../stepwise';
import { tournamentOf } from './arena-view';

export interface ArenaLifecycleDeps<Profile, Settings> {
  discipline: ArenaDiscipline<Profile, Settings>;
  editions: ArenaEditionStore<Settings, Profile>;
  launches: ArenaLaunchLedger;
  settings: ArenaSettingsStore<Settings>;
  prizes: readonly ArenaPrizeGranter[];
  announcer: ArenaAnnouncer;
  now: () => Date;
  onError: (message: string, error: unknown) => Promise<void> | void;
}

export type LifecycleStep = 'draw' | 'round' | 'awards' | 'cancelled' | 'recurrence' | 'idle';

export class ArenaEditionConflictError extends Error {}

export class ArenaWeeklyLimitError extends ArenaEditionConflictError {
  constructor(readonly availableAt: Date) {
    super(`Une édition récompensée par semaine au plus : prochaine possible le ${availableAt.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long', timeStyle: 'short' })}, ou lance-la sans récompense.`);
  }
}

export const ARENA_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const FINAL_WATCH_DELAY_MS = 24 * 60 * 60 * 1000;

export class ArenaLifecycleService<Profile = unknown, Settings = unknown> {
  constructor(private readonly deps: ArenaLifecycleDeps<Profile, Settings>) {}

  async launch(input: ArenaLaunchInput<Settings>): Promise<ArenaEditionRecord<Settings, Profile>> {
    if (await this.deps.editions.active()) throw new ArenaEditionConflictError('Une édition est déjà en cours.');
    if (rewardsTotal(input.rewards) > 0) {
      const availableAt = await this.rewardedLaunchAvailableAt();
      if (availableAt) throw new ArenaWeeklyLimitError(availableAt);
    }
    const settings = await this.deps.settings.get();
    await this.deps.settings.save({ ...settings, defaults: input });
    const { startsAt, size, matchHours, format, settings: disciplineSettings, rewards } = input;
    const edition = await this.deps.editions.create({
      discipline: this.deps.discipline.id,
      status: 'registration',
      startsAt: new Date(startsAt),
      size,
      matchHours,
      format,
      settings: disciplineSettings,
      rewards,
      registrations: [],
      entrants: [],
      matches: [],
      rounds: [],
      awardsAt: null,
      rewardsPaidAt: null,
      finishedAt: null,
      createdAt: this.deps.now(),
      engineVersion: this.deps.discipline.version,
    });
    await this.announce('open', edition);
    return edition;
  }

  async tick(): Promise<LifecycleStep[]> {
    const steps: LifecycleStep[] = [];
    for (let guard = 0; guard < 64; guard++) {
      const step = await this.advance(false);
      if (step === 'idle') break;
      steps.push(step);
    }
    if (await this.recur()) steps.push('recurrence');
    return steps;
  }

  async forceNext(): Promise<LifecycleStep> {
    return this.advance(true);
  }

  async cancel(): Promise<ArenaEditionRecord<Settings, Profile> | null> {
    const edition = await this.deps.editions.active();
    if (!edition) return null;
    const cancelled: ArenaEditionRecord<Settings, Profile> = { ...edition, status: 'cancelled', finishedAt: this.deps.now() };
    if (!(await this.deps.editions.save(cancelled))) throw new ArenaEditionConflictError('L’édition vient de changer, réessaie.');
    await this.announce('cancelled', cancelled);
    return cancelled;
  }

  private async advance(force: boolean): Promise<LifecycleStep> {
    const edition = await this.deps.editions.active();
    if (!edition) return 'idle';
    const now = this.deps.now();

    if (edition.status === 'registration') {
      if (!force && now < edition.startsAt) return 'idle';
      return this.draw(edition, now);
    }
    if (edition.status === 'running') {
      const round = edition.rounds.find(candidate => !candidate.resolved);
      if (!round || (!force && now < round.resolvesAt)) return 'idle';
      return this.playStep(edition, round.index, now);
    }
    if (edition.status === 'awards') {
      if (!force && edition.awardsAt && now < edition.awardsAt) return 'idle';
      return this.award(edition, now);
    }
    return 'idle';
  }

  private async draw(edition: ArenaEditionRecord<Settings, Profile>, now: Date): Promise<LifecycleStep> {
    if (edition.registrations.length === 0) {
      const cancelled: ArenaEditionRecord<Settings, Profile> = { ...edition, status: 'cancelled', finishedAt: now };
      if (await this.deps.editions.save(cancelled)) await this.announce('cancelled', cancelled);
      return 'cancelled';
    }
    if (edition.registrations.length > edition.size) throw new Error(`${edition.registrations.length} inscrits pour un tournoi de ${edition.size}`);
    const rng = createRng(hashSeed(edition.id, 'draw'));
    const entrants = [...shuffled(edition.registrations, rng), ...this.deps.discipline.makeBots(edition.size - edition.registrations.length, rng)];
    const matches = drawFormat(
      edition.format,
      entrants.map(entrant => entrant.id),
    );
    const closesAt = now < edition.startsAt ? now : edition.startsAt;
    const schedule = stepSchedule(closesAt, edition.matchHours, plannedStepCount(planFormat(edition.format, edition.size)));
    const drawn: ArenaEditionRecord<Settings, Profile> = {
      ...edition,
      status: 'running',
      startsAt: closesAt,
      entrants,
      matches,
      rounds: schedule.steps.map((resolvesAt, index) => ({ index, resolvesAt, resolved: false })),
      awardsAt: schedule.awardsAt,
    };
    if (await this.deps.editions.save(drawn)) await this.announce('draw', drawn);
    return 'draw';
  }

  private play(edition: ArenaEditionRecord<Settings, Profile>): PlaySeries<PlayedGame['replay']> {
    const { discipline } = this.deps;
    const entrants = new Map(edition.entrants.map(entrant => [entrant.id, entrant]));
    const context = (bestOf: number) => ({ bestOf, version: edition.engineVersion, settings: edition.settings });
    return function* (match) {
      const series = yield* discipline.simulateMatch(hashSeed(edition.id, match.id), [entrants.get(match.a)!, entrants.get(match.b)!], context(match.bestOf));
      return {
        wins: series.wins,
        winner: series.winner,
        games: series.games.map(game => ({ index: game.index, score: game.score, overtime: game.overtime })),
        replays: series.games,
      };
    };
  }

  private async playStep(edition: ArenaEditionRecord<Settings, Profile>, index: number, now: Date): Promise<LifecycleStep> {
    const { matches, played } = await runYielding(resolvingStep(tournamentOf(edition), index, this.play(edition)));
    await this.deps.editions.saveGames(edition.id, played);
    const last = index === edition.rounds.length - 1;
    const next: ArenaEditionRecord<Settings, Profile> = {
      ...edition,
      status: last ? 'awards' : 'running',
      awardsAt: last ? laterOf(edition.awardsAt, new Date(now.getTime() + FINAL_WATCH_DELAY_MS)) : edition.awardsAt,
      matches,
      rounds: edition.rounds.map(round => (round.index === index ? { ...round, resolved: true } : round)),
    };
    if (await this.deps.editions.save(next)) await this.announce('round', next);
    return 'round';
  }

  private async award(edition: ArenaEditionRecord<Settings, Profile>, now: Date): Promise<LifecycleStep> {
    if (!edition.rewardsPaidAt) {
      for (const award of awardsOf(edition, this.deps.discipline)) {
        for (const prize of this.deps.prizes) await prize.grant(award);
      }
    }
    const finished: ArenaEditionRecord<Settings, Profile> = { ...edition, status: 'finished', rewardsPaidAt: edition.rewardsPaidAt ?? now, finishedAt: now };
    if (!(await this.deps.editions.save(finished))) return 'awards';
    await this.announce('awards', finished);
    return 'awards';
  }

  async nextRecurrenceAt(): Promise<Date | null> {
    const { recurrence } = await this.deps.settings.get();
    if (!recurrence.enabled) return null;
    const last = await this.deps.editions.latest();
    return last ? new Date(last.createdAt.getTime() + ARENA_WEEK_MS) : null;
  }

  private async recur(): Promise<boolean> {
    const due = await this.nextRecurrenceAt();
    const now = this.deps.now();
    if (!due || now < due || (await this.deps.editions.active())) return false;
    const { recurrence, defaults } = await this.deps.settings.get();
    const startsAt = parisDayAt(now, recurrence.registrationDays, defaults.matchHours[0]);
    try {
      await this.launch({ ...defaults, startsAt: startsAt.toISOString() });
      return true;
    } catch (error) {
      await this.deps.onError(`Récurrence ${this.deps.discipline.view.name} non relancée`, error);
      return false;
    }
  }

  private async rewardedLaunchAvailableAt(): Promise<Date | null> {
    const now = this.deps.now();
    const recent = (await this.deps.launches.rewardedLaunchesAfter(new Date(now.getTime() - ARENA_WEEK_MS))).filter(launch => rewardsTotal(launch.rewards) > 0);
    if (recent.length === 0) return null;
    const last = Math.max(...recent.map(launch => launch.createdAt.getTime()));
    return new Date(last + ARENA_WEEK_MS);
  }

  private async announce(kind: ArenaAnnouncement, edition: ArenaEditionRecord<Settings, Profile>): Promise<void> {
    try {
      await this.deps.announcer.announce(kind, edition, await this.deps.settings.get());
    } catch (error) {
      await this.deps.onError(`Annonce ${this.deps.discipline.view.name} « ${kind} » non publiée`, error);
    }
  }
}

export function awardsOf<Profile>(edition: ArenaEditionRecord<unknown, Profile>, discipline: Pick<ArenaDiscipline, 'receiptPrefix' | 'view'>): ArenaAward[] {
  const result = placements(tournamentOf(edition));
  const entrants = new Map(edition.entrants.map(entrant => [entrant.id, entrant]));
  const ranked: [ArenaPlacement, string | null][] = [
    ['champion', result.champion],
    ['finalist', result.finalist],
    ...result.semifinalists.map((id): [ArenaPlacement, string] => ['semifinalist', id]),
  ];
  return ranked.flatMap(([placement, id]) => {
    const entrant = id ? entrants.get(id) : undefined;
    if (!entrant || entrant.isBot) return [];
    return [
      {
        discipline: edition.discipline,
        disciplineName: discipline.view.name,
        editionId: edition.id,
        editionNumber: edition.number,
        userId: entrant.id,
        name: entrant.name,
        placement,
        money: edition.rewards[placement],
        receipt: `${discipline.receiptPrefix}:${edition.id}:${placement}:${entrant.id}`,
      },
    ];
  });
}

function laterOf(current: Date | null, candidate: Date): Date {
  return current && current > candidate ? current : candidate;
}
