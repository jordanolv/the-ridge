import { RlConfigStore, RlDiscordGateway, RlTestTournamentStore, RlTournamentStore, StoredTournament, TournamentReminder, TournamentSlot } from '../rocket-league.types';
import {
  SECOND_CHANCE_DELAY_S,
  TEST_FALLBACK_LEAD_S,
  TEST_LOOKAHEAD_S,
  TEST_TITLE_PREFIX,
} from '../rocket-league.constants';
import { matchesFilters, reminderFor } from './schedule.rules';

export interface TestServiceDeps {
  config: RlConfigStore;
  tournaments: RlTournamentStore;
  testTournaments: RlTestTournamentStore;
  discord: RlDiscordGateway;
  now: () => Date;
}

export type TestAnnouncementResult =
  | { outcome: 'posted'; title: string; basedOn: string | null; fictiveSecondChance: boolean }
  | { outcome: 'no-channel' };

export type TestReminderResult = { outcome: 'sent'; reminders: number } | { outcome: 'no-channel' | 'no-test' };

const FAKE_MODE = 'Soccar';
const FAKE_TEAM_SIZE = 2;

export class RlTournamentTestService {
  constructor(private readonly deps: TestServiceDeps) {}

  private nowS(): number {
    return Math.floor(this.deps.now().getTime() / 1000);
  }

  async announce(): Promise<TestAnnouncementResult> {
    const settings = await this.deps.config.get();
    if (!settings.channelId) return { outcome: 'no-channel' };

    const nowS = this.nowS();
    const upcoming = await this.deps.tournaments.findBetween(nowS + 1, nowS + TEST_LOOKAHEAD_S);
    const real = upcoming.find((tournament) => matchesFilters(tournament, settings)) ?? upcoming[0] ?? null;
    const slot = testSlot(real, nowS);
    const fictiveSecondChance = real?.secondChanceTime == null;

    const tournament = await this.deps.testTournaments.replace(slot, fictiveSecondChance);
    const messageId = await this.deps.discord.postTournament(settings.channelId, tournament);
    await this.deps.testTournaments.saveAnnouncement(tournament.id, settings.channelId, messageId);
    return { outcome: 'posted', title: tournament.title, basedOn: real?.title ?? null, fictiveSecondChance };
  }

  async remind(): Promise<TestReminderResult> {
    const settings = await this.deps.config.get();
    if (!settings.channelId) return { outcome: 'no-channel' };
    const tournament = await this.deps.testTournaments.latest();
    if (!tournament) return { outcome: 'no-test' };

    const reminders: TournamentReminder[] = [reminderFor(tournament, 'main', settings.roleId)!];
    if (tournament.secondChanceTime !== null) {
      reminders.push(reminderFor(tournament, 'secondChance', null) ?? { entry: 'secondChance', roleId: null, userIds: [] });
    }
    for (const reminder of reminders) await this.deps.discord.postReminder(settings.channelId, tournament, reminder);
    return { outcome: 'sent', reminders: reminders.length };
  }
}

function testSlot(real: StoredTournament | null, nowS: number): TournamentSlot {
  const startTime = real?.startTime ?? nowS + TEST_FALLBACK_LEAD_S;
  const mode = real?.mode ?? FAKE_MODE;
  const teamSize = real?.teamSize ?? FAKE_TEAM_SIZE;
  return {
    key: `test:${nowS}`,
    startTime,
    title: `${TEST_TITLE_PREFIX} ${real?.title ?? `${teamSize}v${teamSize} ${mode}`}`,
    mode,
    teamSize,
    secondChanceTime: real?.secondChanceTime ?? startTime + SECOND_CHANCE_DELAY_S,
  };
}
