import {
  RlConfigStore,
  RlDiscordGateway,
  RlLogger,
  RlRegistrationStore,
  RlSettings,
  RlTestTournamentStore,
  RlTournamentStore,
  StoredTournament,
  TournamentEntry,
} from '../rocket-league.types';
import { ANNOUNCE_LEAD_S, REMINDER_LEAD_S, TEST_TOURNAMENT_ID_PREFIX } from '../rocket-league.constants';
import {
  announcementDue,
  lastStart,
  matchesFilters,
  registrationOpen,
  reminderDue,
  reminderFor,
  secondChanceReminderDue,
} from './schedule.rules';

export interface ReminderServiceDeps {
  enabled: boolean;
  config: RlConfigStore;
  tournaments: RlTournamentStore;
  testTournaments: RlTestTournamentStore;
  discord: RlDiscordGateway;
  log: RlLogger;
  now: () => Date;
}

export interface TickResult {
  announced: number;
  reminded: number;
}

export type RegistrationAction = 'join' | 'second' | 'leave';

export type RegistrationResult =
  | { ok: true; tournament: StoredTournament }
  | { ok: false; reason: 'unknown' | 'closed' | 'second-chance-closed' | 'no-second-chance' };

export class RlReminderService {
  constructor(private readonly deps: ReminderServiceDeps) {}

  private nowS(): number {
    return Math.floor(this.deps.now().getTime() / 1000);
  }

  async tick(): Promise<TickResult> {
    const result: TickResult = { announced: 0, reminded: 0 };
    if (!this.deps.enabled) return result;
    const settings = await this.deps.config.get();
    if (!settings.enabled || !settings.channelId) return result;

    const nowS = this.nowS();
    const upcoming = (await this.deps.tournaments.findBetween(nowS - REMINDER_LEAD_S, nowS + ANNOUNCE_LEAD_S))
      .filter((tournament) => matchesFilters(tournament, settings));

    for (const tournament of upcoming) {
      if (reminderDue(tournament, nowS)) {
        if (await this.remind(tournament, 'main', settings, nowS)) result.reminded++;
      } else if (announcementDue(tournament, nowS)) {
        if ((await this.announce(tournament, settings.channelId, nowS)) === 'posted') result.announced++;
      }
      if (secondChanceReminderDue(tournament, nowS) && tournament.announcementMessageId) {
        if (await this.remind(tournament, 'secondChance', settings, nowS)) result.reminded++;
      }
    }
    return result;
  }

  private async announce(tournament: StoredTournament, channelId: string, nowS: number): Promise<'posted' | 'taken' | 'failed'> {
    if (!(await this.deps.tournaments.claimAnnouncement(tournament.id, nowS))) return 'taken';
    try {
      const messageId = await this.deps.discord.postTournament(channelId, tournament);
      await this.deps.tournaments.saveAnnouncement(tournament.id, channelId, messageId);
      return 'posted';
    } catch (error) {
      await this.deps.tournaments.releaseAnnouncement(tournament.id);
      this.deps.log('error', 'Annonce de tournoi RL échouée', `${tournament.title} : ${String(error)}`);
      return 'failed';
    }
  }

  private async remind(tournament: StoredTournament, entry: TournamentEntry, settings: RlSettings, nowS: number): Promise<boolean> {
    const channelId = settings.channelId!;
    if (!(await this.deps.tournaments.claimReminder(tournament.id, entry, nowS))) return false;
    try {
      if (!tournament.announcementMessageId) {
        const announced = await this.announce(tournament, channelId, nowS);
        if (announced === 'failed') {
          await this.deps.tournaments.releaseReminder(tournament.id, entry);
          return false;
        }
        tournament = (await this.deps.tournaments.findById(tournament.id)) ?? tournament;
      }
      const reminder = reminderFor(tournament, entry, settings.roleId);
      if (!reminder) return false;
      await this.deps.discord.postReminder(channelId, tournament, reminder);
      return true;
    } catch (error) {
      await this.deps.tournaments.releaseReminder(tournament.id, entry);
      this.deps.log('error', 'Rappel de tournoi RL échoué', `${tournament.title} : ${String(error)}`);
      return false;
    }
  }

  private storeFor(buttonTarget: string): [RlRegistrationStore, string] {
    return buttonTarget.startsWith(TEST_TOURNAMENT_ID_PREFIX)
      ? [this.deps.testTournaments, buttonTarget.slice(TEST_TOURNAMENT_ID_PREFIX.length)]
      : [this.deps.tournaments, buttonTarget];
  }

  async register(buttonTarget: string, userId: string, action: RegistrationAction): Promise<RegistrationResult> {
    const [store, tournamentId] = this.storeFor(buttonTarget);
    const tournament = await store.findById(tournamentId);
    if (!tournament) return { ok: false, reason: 'unknown' };
    const nowS = this.nowS();

    let updated: StoredTournament | null;
    if (action === 'leave') {
      if (lastStart(tournament) <= nowS) return { ok: false, reason: 'closed' };
      updated = await store.removeParticipant(tournamentId, userId);
    } else {
      const entry: TournamentEntry = action === 'join' ? 'main' : 'secondChance';
      if (entry === 'secondChance' && tournament.secondChanceTime === null) return { ok: false, reason: 'no-second-chance' };
      if (!registrationOpen(tournament, entry, nowS)) return { ok: false, reason: entry === 'main' ? 'closed' : 'second-chance-closed' };
      updated = await store.addParticipant(tournamentId, entry, userId);
    }
    return updated ? { ok: true, tournament: updated } : { ok: false, reason: 'unknown' };
  }
}
