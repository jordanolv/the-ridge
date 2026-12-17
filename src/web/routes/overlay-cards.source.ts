import type { BotClient } from '../../bot/client';
import { getGuildId } from '../../shared/guild';
import { LogService } from '../../shared/logs/logs.service';
import { toParisDayYMD } from '../../shared/time/day-split';
import UserModel from '../../features/user/models/user.model';
import QuizConfigModel from '../../features/quiz/models/quiz-config.model';
import { AppConfigService } from '../../features/discord/services/app-config.service';
import { PartyService } from '../../features/party/services/party.service';
import { ChallengeRepository } from '../../features/challenges/repositories/challenge.repository';
import { remainingMilestones } from '../../features/challenges/services/milestone.rules';
import { rlRankServices } from '../../features/rocket-league/services/rl.runtime';
import { RANKED_PLAYLISTS, rankLabel } from '../../features/rocket-league/services/rank.rules';
import { matchesFilters } from '../../features/rocket-league/services/schedule.rules';
import { RlConfigRepository } from '../../features/rocket-league/repositories/rl-config.repository';
import { RlTournamentRepository } from '../../features/rocket-league/repositories/rl-tournament.repository';
import { SECOND_CHANCE_DELAY_S } from '../../features/rocket-league/rocket-league.constants';
import { ArcadeScheduleService } from '../../features/arcade/schedule/services/arcade-schedule.service';
import { BingoRepository } from '../../features/arcade/bingo/repositories/bingo.repository';
import { JustePrixRepository } from '../../features/arcade/juste-prix/repositories/juste-prix.repository';
import { AvalancheRepository } from '../../features/arcade/avalanche/repositories/avalanche.repository';
import { EnigmeRepository } from '../../features/arcade/enigme/repositories/enigme.repository';
import type { CardSection, OverlayCards } from '../../features/overlay/overlay.types';
import type { OverlayAvatars } from '../../features/overlay/services/overlay-avatars';
import { guildMemberLookup } from '../../features/overlay/services/overlay-avatars.discord';
import {
  CARD_ROWS,
  challengesCard,
  gamesCard,
  leaderboardCard,
  nextPartyCard,
  rocketLeagueCard,
  type ActivityScore,
  type ArcadeGame,
  type ArcadeSource,
  type ChallengeSource,
  type MemberLookup,
  type PartySource,
  type QuizSource,
  type RankedPlaylistSource,
  type TournamentSource,
  upcomingTournaments,
} from '../../features/overlay/services/overlay-cards';

type Loaded<T> = { ok: true; value: T } | { ok: false };

export async function attempt<T>(name: string, load: () => Promise<T>): Promise<Loaded<T>> {
  try {
    return { ok: true, value: await load() };
  } catch (error) {
    await LogService.error(`Carte overlay « ${name} » : ${(error as Error).message}`, { feature: 'overlay' }).catch(() => undefined);
    return { ok: false };
  }
}

export function section<T, D>(loaded: Loaded<T | null>, build: (value: T) => D): CardSection<D> {
  if (!loaded.ok) return { status: 'error' };
  if (loaded.value === null) return { status: 'disabled' };
  return { status: 'ok', data: build(loaded.value) };
}

async function activityScores(): Promise<ActivityScore[]> {
  const users = await UserModel.find({ 'stats.activityPoints': { $gt: 0 } })
    .sort({ 'stats.activityPoints': -1 })
    .limit(CARD_ROWS)
    .select('discordId name stats.activityPoints')
    .lean();
  return users.map(user => ({ discordId: user.discordId, name: user.name, points: user.stats?.activityPoints ?? 0 }));
}

interface RankedServer {
  linkedCount: number;
  playlists: RankedPlaylistSource[];
  tournaments: TournamentSource[] | null;
}

const TOURNAMENTS_SCANNED = 30;

export async function announcedTournamentSources(now: Date): Promise<TournamentSource[] | null> {
  const settings = await RlConfigRepository.get();
  if (!settings.enabled || !settings.channelId) return null;
  const nowS = Math.floor(now.getTime() / 1000);
  const stored = await RlTournamentRepository.findUpcoming(nowS - SECOND_CHANCE_DELAY_S, TOURNAMENTS_SCANNED);
  return stored.filter(tournament => matchesFilters(tournament, settings));
}

async function announcedTournaments(now: Date): Promise<TournamentSource[] | null> {
  const announced = await announcedTournamentSources(now);
  return announced && upcomingTournaments(announced, now);
}

async function rankedServer(now: Date): Promise<RankedServer | null> {
  const known = await rlRankServices().ranks.knownStandings();
  if (!known) return null;
  return {
    linkedCount: known.linkedCount,
    tournaments: await announcedTournaments(now),
    playlists: known.standings.map(standing => ({
      label: RANKED_PLAYLISTS.find(playlist => playlist.id === standing.playlist)?.label ?? standing.playlist,
      rows: standing.rows.map(row => ({
        discordId: row.discordId,
        rank: rankLabel(row.rank),
        mmr: row.rank.mmr,
        takenAtS: known.takenAt.get(row.discordId) ?? 0,
      })),
    })),
  };
}

async function parties(): Promise<PartySource[]> {
  const events = await PartyService.getActiveEvents();
  return events.flatMap(event =>
    event.status === 'ended'
      ? []
      : [{
          name: event.eventInfo.name,
          game: event.eventInfo.game,
          dateTime: new Date(event.eventInfo.dateTime),
          maxSlots: event.eventInfo.maxSlots,
          participants: event.participants ?? [],
          status: event.status,
        }],
  );
}

async function challenges(): Promise<ChallengeSource[]> {
  const records = await ChallengeRepository.list();
  return records.map(record => ({
    title: record.title,
    unit: record.unit,
    status: record.status,
    currentTarget: record.state.currentTarget,
    finalTarget: record.finalTarget,
    streak: record.state.streak,
    lastValidatedDay: record.state.lastValidatedDay,
    completedDay: record.state.completedDay,
    nextMilestone: remainingMilestones(record.milestones, record.milestoneAwards)[0]?.target ?? null,
  }));
}

async function quiz(): Promise<QuizSource> {
  const config = await QuizConfigModel.findOne().select('enabled activeUntil activeAnswers').lean();
  return {
    enabled: config?.enabled ?? true,
    activeUntil: config?.activeUntil ? new Date(config.activeUntil) : null,
    answerCount: Object.keys(config?.activeAnswers ?? {}).length,
  };
}

const date = (value: Date | undefined | null): Date | null => (value ? new Date(value) : null);

async function arcadeState(game: ArcadeGame): Promise<Omit<ArcadeSource, 'game' | 'enabled'>> {
  const idle = { active: false, players: 0, endsAt: null, registrationEndsAt: null, nextSpawnAt: null };
  switch (game) {
    case 'bingo': {
      const state = await BingoRepository.get();
      return { ...idle, active: Boolean(state?.activeThreadId), players: state?.activeGuessers?.length ?? 0, nextSpawnAt: date(state?.nextSpawnAt) };
    }
    case 'justePrix': {
      const state = await JustePrixRepository.get();
      return {
        ...idle,
        active: Boolean(state?.activeThreadId),
        players: Object.keys(state?.guesses ?? {}).length,
        endsAt: date(state?.activeEndsAt),
        nextSpawnAt: date(state?.nextSpawnAt),
      };
    }
    case 'avalanche': {
      const state = await AvalancheRepository.get();
      return {
        ...idle,
        active: Boolean(state?.activeThreadId),
        players: Object.keys(state?.players ?? {}).length,
        registrationEndsAt: date(state?.registrationEndsAt),
      };
    }
    case 'enigme': {
      const state = await EnigmeRepository.get();
      return {
        ...idle,
        active: Boolean(state?.activeThreadId),
        players: state?.solvers?.length ?? 0,
        endsAt: date(state?.endsAt),
        nextSpawnAt: date(state?.nextSpawnAt),
      };
    }
  }
}

async function todaysArcade(now: Date): Promise<ArcadeSource | null> {
  const week = await ArcadeScheduleService.getCurrentWeek();
  const game = week.games[toParisDayYMD(now)];
  if (!game) return null;
  const config = await AppConfigService.getConfig();
  const enabled = config?.features?.arcade?.[game]?.enabled ?? true;
  return { game, enabled, ...(await arcadeState(game)) };
}

async function games(now: Date) {
  const [quizSource, arcade] = await Promise.all([quiz(), todaysArcade(now)]);
  return { quiz: quizSource, arcade };
}

export function createOverlayCardsSource(client: BotClient, avatars: OverlayAvatars): () => Promise<OverlayCards> {
  return async () => {
    const now = new Date();
    const [scores, ranked, events, relays, played] = await Promise.all([
      attempt('classement', activityScores),
      attempt('rocket-league', () => rankedServer(now)),
      attempt('soirée', parties),
      attempt('challenges', challenges),
      attempt('jeux', () => games(now)),
    ]);

    const ids = [
      ...(scores.ok ? scores.value.map(score => score.discordId) : []),
      ...(ranked.ok && ranked.value ? ranked.value.playlists.flatMap(playlist => playlist.rows.slice(0, CARD_ROWS).map(row => row.discordId)) : []),
      ...(ranked.ok && ranked.value?.tournaments ? ranked.value.tournaments.flatMap(tournament => tournament.participants.slice(0, CARD_ROWS)) : []),
      ...(events.ok ? events.value.flatMap(event => event.participants.slice(0, CARD_ROWS)) : []),
    ];
    const member: MemberLookup = await guildMemberLookup(client.guilds.cache.get(getGuildId()), avatars, ids);

    return {
      leaderboard: section(scores, value => leaderboardCard(value, member)),
      rocketLeague: section(ranked, value => rocketLeagueCard(value.linkedCount, value.playlists, value.tournaments, member, now)),
      nextParty: section(events, value => nextPartyCard(value, member, now)),
      challenges: section(relays, value => challengesCard(value, toParisDayYMD(now))),
      games: section(played, value => gamesCard(value.quiz, value.arcade, now)),
      updatedAt: now.toISOString(),
    };
  };
}
