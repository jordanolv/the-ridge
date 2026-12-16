import { RlConfigStore, RlDiscordGateway, RlLogger, RlSettings, RlTournamentStore, StoredTournament } from '../rocket-league.types';
import { ANNOUNCE_LEAD_S } from '../rocket-league.constants';
import { announcementDue, matchesFilters, registrationOpen, reminderDue } from './schedule.rules';

export interface ReminderServiceDeps {
  enabled: boolean;
  config: RlConfigStore;
  tournaments: RlTournamentStore;
  discord: RlDiscordGateway;
  log: RlLogger;
  now: () => Date;
}

export interface TickResult {
  announced: number;
  reminded: number;
}

export type RegistrationResult =
  | { ok: true; tournament: StoredTournament }
  | { ok: false; reason: 'unknown' | 'closed' };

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
    const upcoming = (await this.deps.tournaments.findBetween(nowS + 1, nowS + ANNOUNCE_LEAD_S))
      .filter((tournament) => matchesFilters(tournament, settings));

    for (const tournament of upcoming) {
      if (reminderDue(tournament, nowS)) {
        if (await this.remind(tournament, settings, nowS)) result.reminded++;
      } else if (announcementDue(tournament, nowS)) {
        if ((await this.announce(tournament, settings.channelId, nowS)) === 'posted') result.announced++;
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

  private async remind(tournament: StoredTournament, settings: RlSettings, nowS: number): Promise<boolean> {
    const channelId = settings.channelId!;
    if (!(await this.deps.tournaments.claimReminder(tournament.id, nowS))) return false;
    try {
      if (!tournament.announcementMessageId) {
        const announced = await this.announce(tournament, channelId, nowS);
        if (announced === 'failed') {
          await this.deps.tournaments.releaseReminder(tournament.id);
          return false;
        }
        tournament = (await this.deps.tournaments.findById(tournament.id)) ?? tournament;
      }
      await this.deps.discord.postReminder(channelId, tournament, settings.roleId);
      return true;
    } catch (error) {
      await this.deps.tournaments.releaseReminder(tournament.id);
      this.deps.log('error', 'Rappel de tournoi RL échoué', `${tournament.title} : ${String(error)}`);
      return false;
    }
  }

  async register(tournamentId: string, userId: string, joining: boolean): Promise<RegistrationResult> {
    const tournament = await this.deps.tournaments.findById(tournamentId);
    if (!tournament) return { ok: false, reason: 'unknown' };
    if (!registrationOpen(tournament, this.nowS())) return { ok: false, reason: 'closed' };
    const updated = joining
      ? await this.deps.tournaments.addParticipant(tournamentId, userId)
      : await this.deps.tournaments.removeParticipant(tournamentId, userId);
    return updated ? { ok: true, tournament: updated } : { ok: false, reason: 'unknown' };
  }
}
