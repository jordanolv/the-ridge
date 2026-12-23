import { placements } from '../bracket/bracket';
import type { KickoffEditionRecord, KickoffEditionStore, KickoffSettingsStore } from '../kickoff.ports';
import { parseLaunchInput, roundCount, roundName, type LaunchInputError } from '../kickoff.rules';
import type { KickoffAdminEdition, KickoffAdminSettings, KickoffAdminView } from '../kickoff.types';
import type { KickoffLifecycleService, LifecycleStep } from './kickoff-lifecycle.service';
import { nextEventAt } from './kickoff-view';

export interface KickoffAdminDeps {
  editions: KickoffEditionStore;
  settings: KickoffSettingsStore;
  lifecycle: Pick<KickoffLifecycleService, 'launch' | 'forceNext' | 'cancel' | 'nextRecurrenceAt'>;
  now: () => Date;
}

const HISTORY_SIZE = 8;
const SNOWFLAKE = /^\d{17,20}$/;

export const LAUNCH_ERRORS: Record<LaunchInputError, string> = {
  startsAt: 'La clôture des inscriptions doit être une date future.',
  bracketSize: 'Taille de tableau invalide (8, 16 ou 32).',
  roundHour: 'Heure des tours invalide (0 à 23).',
  rewards: 'Récompenses invalides : 50 au plus par place, 150 au total par édition.',
};

function adminEdition(edition: KickoffEditionRecord): KickoffAdminEdition {
  const total = roundCount(edition.bracketSize);
  return {
    id: edition.id,
    number: edition.number,
    status: edition.status,
    startsAt: edition.startsAt.toISOString(),
    roundHour: edition.roundHour,
    bracketSize: edition.bracketSize,
    rewards: edition.rewards,
    humans: edition.registrations.map(entrant => ({ id: entrant.id, name: entrant.name })),
    rounds: edition.rounds.map(round => ({ index: round.index, name: roundName(round.index, total), resolvesAt: round.resolvesAt.toISOString(), resolved: round.resolved })),
    nextEventAt: nextEventAt(edition)?.toISOString() ?? null,
    rewardsPaid: Boolean(edition.rewardsPaidAt),
  };
}

export function parseSettingsPatch(raw: unknown, current: KickoffAdminSettings): KickoffAdminSettings | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const patch = raw as Record<string, unknown>;
  const next = { ...current, recurrence: { ...current.recurrence } };
  if ('announceChannelId' in patch) {
    const channel = patch.announceChannelId;
    if (channel !== null && (typeof channel !== 'string' || !SNOWFLAKE.test(channel))) return null;
    next.announceChannelId = channel as string | null;
  }
  if ('recurrence' in patch) {
    const recurrence = patch.recurrence as Record<string, unknown> | null;
    if (typeof recurrence !== 'object' || recurrence === null) return null;
    if ('enabled' in recurrence) {
      if (typeof recurrence.enabled !== 'boolean') return null;
      next.recurrence.enabled = recurrence.enabled;
    }
    if ('registrationDays' in recurrence) {
      const days = recurrence.registrationDays;
      if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 7) return null;
      next.recurrence.registrationDays = days;
    }
  }
  return next;
}

export class KickoffAdminService {
  constructor(private readonly deps: KickoffAdminDeps) {}

  async view(): Promise<KickoffAdminView> {
    const [settings, active, finished, nextRecurrenceAt] = await Promise.all([
      this.deps.settings.get(),
      this.deps.editions.active(),
      this.deps.editions.finished(HISTORY_SIZE),
      this.deps.lifecycle.nextRecurrenceAt(),
    ]);
    return {
      settings,
      current: active ? adminEdition(active) : null,
      nextRecurrenceAt: nextRecurrenceAt?.toISOString() ?? null,
      history: finished.map(edition => {
        const champion = placements(edition.matches).champion;
        return {
          id: edition.id,
          number: edition.number,
          status: edition.status,
          champion: edition.entrants.find(entrant => entrant.id === champion)?.name ?? null,
          finishedAt: edition.finishedAt?.toISOString() ?? null,
        };
      }),
    };
  }

  async saveSettings(raw: unknown): Promise<KickoffAdminSettings | null> {
    const next = parseSettingsPatch(raw, await this.deps.settings.get());
    if (!next) return null;
    await this.deps.settings.save(next);
    return next;
  }

  async launch(raw: unknown): Promise<{ ok: true; edition: KickoffAdminEdition } | { ok: false; error: string }> {
    const parsed = parseLaunchInput(raw, this.deps.now());
    if ('field' in parsed) return { ok: false, error: LAUNCH_ERRORS[parsed.field] };
    return { ok: true, edition: adminEdition(await this.deps.lifecycle.launch(parsed.input)) };
  }

  async forceNext(): Promise<LifecycleStep> {
    return this.deps.lifecycle.forceNext();
  }

  async cancel(): Promise<boolean> {
    return (await this.deps.lifecycle.cancel()) !== null;
  }
}
