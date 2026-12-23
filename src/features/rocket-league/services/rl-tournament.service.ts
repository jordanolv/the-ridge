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
import { ANNOUNCE_LEAD_S, TEST_TOURNAMENT_ID_PREFIX } from '../rocket-league.constants';
import { announcementDue, lastStart, matchesFilters, registrationOpen } from './schedule.rules';

export interface TournamentServiceDeps {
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
}

export type RegistrationAction = 'join' | 'second' | 'leave';

export type RegistrationResult =
  | { ok: true; tournament: StoredTournament }
  | { ok: false; reason: 'unknown' | 'closed' | 'second-chance-closed' | 'no-second-chance' };

export class RlTournamentService {
  constructor(private readonly deps: TournamentServiceDeps) {}

  private nowS(): number {
    return Math.floor(this.deps.now().getTime() / 1000);
  }

  async tick(): Promise<TickResult> {
    const result: TickResult = { announced: 0 };
    if (!this.deps.enabled) return result;
    const settings = await this.deps.config.get();
    if (!settings.enabled || !settings.channelId) return result;

    const nowS = this.nowS();
    const due = (await this.deps.tournaments.findBetween(nowS + 1, nowS + ANNOUNCE_LEAD_S))
      .filter((tournament) => matchesFilters(tournament, settings) && announcementDue(tournament, nowS));

    for (const tournament of due) {
      if (await this.announce(tournament, settings, nowS)) result.announced++;
    }
    return result;
  }

  private async announce(tournament: StoredTournament, settings: RlSettings, nowS: number): Promise<boolean> {
    const channelId = settings.channelId!;
    if (!(await this.deps.tournaments.claimAnnouncement(tournament.id, nowS, settings.roleId))) return false;
    try {
      const messageId = await this.deps.discord.postTournament(channelId, { ...tournament, announcementRoleId: settings.roleId });
      await this.deps.tournaments.saveAnnouncement(tournament.id, channelId, messageId);
      return true;
    } catch (error) {
      await this.deps.tournaments.releaseAnnouncement(tournament.id);
      this.deps.log('error', 'Annonce de tournoi RL échouée', `${tournament.title} : ${String(error)}`);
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
