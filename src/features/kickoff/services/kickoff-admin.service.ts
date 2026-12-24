import { placements } from '../bracket/bracket';
import type { KickoffChannelStore, KickoffEditionRecord, KickoffEditionStore, KickoffSettingsStore } from '../kickoff.ports';
import { parseChannelSettingsPatch, parseLaunchInput, type LaunchInputError } from '../kickoff.rules';
import type { KickoffAdminChannel, KickoffAdminEdition, KickoffAdminSettings, KickoffAdminView } from '../kickoff.types';
import type { KickoffLifecycleService, LifecycleStep } from './kickoff-lifecycle.service';
import { adminChannel } from './kickoff-channel.service';
import { nextEventAt, scheduleView } from './kickoff-view';

export interface KickoffAdminDeps {
  editions: KickoffEditionStore;
  channels: Pick<KickoffChannelStore, 'byEdition'>;
  settings: KickoffSettingsStore;
  lifecycle: Pick<KickoffLifecycleService, 'launch' | 'forceNext' | 'cancel' | 'nextRecurrenceAt'>;
  now: () => Date;
}

const HISTORY_SIZE = 8;
const SNOWFLAKE = /^\d{17,20}$/;

export const LAUNCH_ERRORS: Record<LaunchInputError, string> = {
  startsAt: 'La clôture des inscriptions doit être une date future.',
  bracketSize: 'Taille de tournoi invalide (8 ou 16).',
  matchHours: 'Heures des passages invalides : 1 à 4 heures différentes, de 0 à 23.',
  bestOf: 'Format des séries invalide (BO3 ou BO5).',
  grandFinalReset: 'Choisis si la grande finale peut être rejouée (reset).',
  gameSeconds: 'Durée des manches invalide (2 min 30 ou 5 min).',
  rewards: 'Récompenses invalides : 50 au plus par place, 150 au total par édition.',
};

function adminEdition(edition: KickoffEditionRecord, channel: KickoffAdminChannel | null): KickoffAdminEdition {
  return {
    id: edition.id,
    number: edition.number,
    status: edition.status,
    startsAt: edition.startsAt.toISOString(),
    format: edition.format,
    config: edition.config,
    rewards: edition.rewards,
    humans: edition.registrations.map(entrant => ({ id: entrant.id, name: entrant.name })),
    schedule: scheduleView(edition),
    nextEventAt: nextEventAt(edition)?.toISOString() ?? null,
    rewardsPaid: Boolean(edition.rewardsPaidAt),
    channel,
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
  if ('channel' in patch) {
    const channel = parseChannelSettingsPatch(patch.channel, current.channel);
    if (!channel) return null;
    next.channel = channel;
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
      current: active ? await this.adminEdition(active) : null,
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
    return { ok: true, edition: await this.adminEdition(await this.deps.lifecycle.launch(parsed.input)) };
  }

  private async adminEdition(edition: KickoffEditionRecord): Promise<KickoffAdminEdition> {
    return adminEdition(edition, adminChannel(await this.deps.channels.byEdition(edition.id)));
  }

  async forceNext(): Promise<LifecycleStep> {
    return this.deps.lifecycle.forceNext();
  }

  async cancel(): Promise<boolean> {
    return (await this.deps.lifecycle.cancel()) !== null;
  }
}
