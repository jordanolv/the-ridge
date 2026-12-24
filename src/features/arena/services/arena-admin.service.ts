import type { ArenaChannelStore, ArenaEditionRecord, ArenaEditionStore, ArenaSettingsStore } from '../arena.ports';
import { isRecord, parseChannelSettingsPatch, parseLaunchInput, SNOWFLAKE } from '../arena.rules';
import type { ArenaAdminChannel, ArenaAdminDiscipline, ArenaAdminEdition, ArenaAdminSettings, ArenaAdminView } from '../arena.types';
import type { AnyDiscipline, ArenaDiscipline } from '../discipline';
import { describeFormat } from '../formats/format.rules';
import { placements } from '../formats/tournament';
import type { ArenaLifecycleService, LifecycleStep } from './arena-lifecycle.service';
import { adminChannel } from './arena-channel.service';
import { nextEventAt, scheduleView, tournamentOf } from './arena-view';

export interface ArenaAdminDeps<Profile, Settings> {
  discipline: ArenaDiscipline<Profile, Settings>;
  editions: ArenaEditionStore<Settings, Profile>;
  channels: Pick<ArenaChannelStore, 'byEdition'>;
  settings: ArenaSettingsStore<Settings>;
  lifecycle: Pick<ArenaLifecycleService<Profile, Settings>, 'launch' | 'forceNext' | 'cancel' | 'nextRecurrenceAt'>;
  now: () => Date;
}

const HISTORY_SIZE = 8;

export function adminDiscipline(discipline: AnyDiscipline): ArenaAdminDiscipline {
  return { ...discipline.view, settingFields: [...discipline.settingFields], defaultSize: discipline.defaults.size };
}

function adminEdition<Settings>(edition: ArenaEditionRecord<Settings, unknown>, discipline: ArenaDiscipline<unknown, Settings>, channel: ArenaAdminChannel | null): ArenaAdminEdition<Settings> {
  return {
    id: edition.id,
    number: edition.number,
    status: edition.status,
    startsAt: edition.startsAt.toISOString(),
    size: edition.size,
    matchHours: edition.matchHours,
    format: edition.format,
    formatSummary: describeFormat(edition.format, edition.size),
    settings: edition.settings,
    settingsSummary: discipline.describeSettings(edition.settings),
    rewards: edition.rewards,
    humans: edition.registrations.map(entrant => ({ id: entrant.id, name: entrant.name })),
    schedule: scheduleView(edition),
    nextEventAt: nextEventAt(edition)?.toISOString() ?? null,
    rewardsPaid: Boolean(edition.rewardsPaidAt),
    channel,
  };
}

export function parseSettingsPatch<Settings>(raw: unknown, current: ArenaAdminSettings<Settings>): ArenaAdminSettings<Settings> | null {
  if (!isRecord(raw)) return null;
  const next = { ...current, recurrence: { ...current.recurrence } };
  if ('announceChannelId' in raw) {
    const channel = raw.announceChannelId;
    if (channel !== null && (typeof channel !== 'string' || !SNOWFLAKE.test(channel))) return null;
    next.announceChannelId = channel as string | null;
  }
  if ('channel' in raw) {
    const channel = parseChannelSettingsPatch(raw.channel, current.channel);
    if (!channel) return null;
    next.channel = channel;
  }
  if ('recurrence' in raw) {
    const recurrence = raw.recurrence;
    if (!isRecord(recurrence)) return null;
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

export class ArenaAdminService<Profile = unknown, Settings = unknown> {
  constructor(private readonly deps: ArenaAdminDeps<Profile, Settings>) {}

  async view(): Promise<ArenaAdminView<Settings>> {
    const [settings, active, finished, nextRecurrenceAt] = await Promise.all([
      this.deps.settings.get(),
      this.deps.editions.active(),
      this.deps.editions.finished(HISTORY_SIZE),
      this.deps.lifecycle.nextRecurrenceAt(),
    ]);
    return {
      discipline: adminDiscipline(this.deps.discipline),
      settings,
      current: active ? await this.adminEdition(active) : null,
      nextRecurrenceAt: nextRecurrenceAt?.toISOString() ?? null,
      history: finished.map(edition => {
        const { champion } = placements(tournamentOf(edition));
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

  async saveSettings(raw: unknown): Promise<ArenaAdminSettings<Settings> | null> {
    const next = parseSettingsPatch(raw, await this.deps.settings.get());
    if (!next) return null;
    await this.deps.settings.save(next);
    return next;
  }

  async launch(raw: unknown): Promise<{ ok: true; edition: ArenaAdminEdition<Settings> } | { ok: false; error: string }> {
    const { discipline } = this.deps;
    const parsed = parseLaunchInput(raw, this.deps.now(), value => discipline.parseSettings(value), discipline.settingsError);
    if ('error' in parsed) return { ok: false, error: parsed.error };
    return { ok: true, edition: await this.adminEdition(await this.deps.lifecycle.launch(parsed.input)) };
  }

  async forceNext(): Promise<LifecycleStep> {
    return this.deps.lifecycle.forceNext();
  }

  async cancel(): Promise<boolean> {
    return (await this.deps.lifecycle.cancel()) !== null;
  }

  private async adminEdition(edition: ArenaEditionRecord<Settings, Profile>): Promise<ArenaAdminEdition<Settings>> {
    return adminEdition(edition, this.deps.discipline as ArenaDiscipline<unknown, Settings>, adminChannel(await this.deps.channels.byEdition(edition.id)));
  }
}
