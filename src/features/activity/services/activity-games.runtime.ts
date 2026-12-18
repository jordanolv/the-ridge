import type { Client } from 'discord.js';
import { AvalancheRepository } from '../../arcade/avalanche/repositories/avalanche.repository';
import { BingoRepository } from '../../arcade/bingo/repositories/bingo.repository';
import { ENIGME_MAX_ATTEMPTS } from '../../arcade/enigme/constants/enigme.constants';
import { EnigmeRepository } from '../../arcade/enigme/repositories/enigme.repository';
import { ENIGME_TYPE_LABELS } from '../../arcade/enigme/services/enigme-bank.service';
import { JustePrixRepository } from '../../arcade/juste-prix/repositories/juste-prix.repository';
import { GameResultRepository } from '../../arcade/results/repositories/game-result.repository';
import type { GameResult } from '../../arcade/results/models/game-result.model';
import { ArcadeScheduleService } from '../../arcade/schedule/services/arcade-schedule.service';
import { BetRepository } from '../../bet/repositories/bet.repository';
import { BetService } from '../../bet/services/bet.service';
import type { IBet } from '../../bet/models/bet.model';
import { ChallengeRepository } from '../../challenges/repositories/challenge.repository';
import { ChallengeProofRepository } from '../../challenges/repositories/challenge-proof.repository';
import type { ChallengeRecord } from '../../challenges/challenge.types';
import { GamesForumService } from '../../discord/services/games-forum.service';
import { QuizConfigRepository } from '../../quiz/repositories/quiz-config.repository';
import { UserRepository } from '../../user/services/user.repository';
import { UserService } from '../../user/services/user.service';
import { getGuildId } from '../../../shared/guild';
import { toParisDayYMD } from '../../../shared/time/day-split';
import type { DailyGameId, GamesSummary } from '../games.types';
import { activityContextDeps } from './activity-context.runtime';
import { buildGamesSummary, namedUserIds, type BetSnapshot, type EnigmeSnapshot, type GamesSnapshot, type QuizSnapshot, type ResultSnapshot } from './activity-games';

const BETS_SETTLED_DAYS = 7;
const BETS_LIMIT = 12;
const RESULTS_LIMIT = 8;
const MY_RESULTS_LIMIT = 5;

const users = new UserRepository();

type ChannelAccess = (channelId: string | null | undefined) => Promise<boolean>;

function channelAccess(client: Client, userId: string, guildId: string): ChannelAccess {
  const { canAccess } = activityContextDeps(client);
  const seen = new Map<string, Promise<boolean>>();
  return channelId => {
    if (!channelId) return Promise.resolve(false);
    let allowed = seen.get(channelId);
    if (!allowed) {
      allowed = canAccess(userId, { guildId, channelId }).catch(() => false);
      seen.set(channelId, allowed);
    }
    return allowed;
  };
}

async function visible<T>(items: T[], channelOf: (item: T) => string | null | undefined, canView: ChannelAccess): Promise<T[]> {
  const allowed = await Promise.all(items.map(item => canView(channelOf(item))));
  return items.filter((_, index) => allowed[index]);
}

async function enigmeSnapshot(userId: string): Promise<EnigmeSnapshot | null> {
  const state = await EnigmeRepository.get();
  if (!state) return null;
  return {
    activeThreadId: state.activeThreadId,
    riddleType: state.riddle?.type,
    startedAt: state.startedAt,
    endsAt: state.endsAt,
    nextSpawnAt: state.nextSpawnAt,
    solvers: (state.solvers ?? []).map(s => ({ userId: s.userId, usedHint: s.usedHint })),
    me: {
      opened: Boolean(state.revealedAt?.[userId]),
      attemptsUsed: state.attempts?.[userId] ?? 0,
      hintTaken: Boolean(state.hintedAt?.[userId]),
    },
  };
}

async function quizSnapshot(): Promise<QuizSnapshot | null> {
  const config = await QuizConfigRepository.get();
  if (!config) return null;
  return {
    enabled: config.enabled !== false,
    activeUntil: config.activeUntil,
    activeQuestions: (config.activeQuestions ?? []).map(q => ({ id: q.id, theme: q.theme })),
    activeThemeChoices: config.activeThemeChoices ?? {},
    activeAnswers: config.activeAnswers ?? {},
  };
}

async function challengesFor(userId: string, canView: ChannelAccess) {
  const published = (await ChallengeRepository.list()).filter(c => c.status === 'published');
  const challenges = await visible<ChallengeRecord>(published, c => c.discord.channelId, canView);
  const proofs = await Promise.all(challenges.map(c => ChallengeProofRepository.listByChallenge(c.id, ['pending', 'validating'])));
  return { challenges, myProofs: proofs.flat().filter(p => p.userId === userId) };
}

function betSnapshot(bet: IBet & { _id: unknown; updatedAt?: Date }, now: Date): BetSnapshot {
  return {
    id: String(bet._id),
    title: bet.title,
    status: bet.status,
    channelId: bet.channelId,
    messageId: bet.messageId,
    options: bet.options.map(o => ({ name: o.name, totalAmount: o.totalAmount, entryCount: o.entryCount })),
    entries: bet.entries.map(e => ({ userId: e.userId, optionIndex: e.optionIndex, amount: e.amount })),
    winnerIndex: bet.winnerIndex,
    rakePercent: bet.rakePercent,
    updatedAt: bet.updatedAt ?? now,
  };
}

async function betsFor(now: Date, canView: ChannelAccess): Promise<BetSnapshot[]> {
  const since = new Date(now.getTime() - BETS_SETTLED_DAYS * 86_400_000);
  const bets = await BetRepository.listCurrentAndSettledSince(since, BETS_LIMIT);
  const allowed = await visible(bets, bet => bet.channelId, canView);
  const active = allowed.filter(bet => bet.status === 'open' || bet.status === 'locked');
  const settled = allowed.filter(bet => bet.status !== 'open' && bet.status !== 'locked').slice(0, Math.max(0, BETS_LIMIT - active.length));
  return [...active, ...settled].map(bet => betSnapshot(bet as IBet & { _id: unknown; updatedAt?: Date }, now));
}

const resultSnapshot = (result: GameResult): ResultSnapshot => ({ game: result.game as DailyGameId, userId: result.userId, rank: result.rank, at: result.at });

async function gameAccess(canView: ChannelAccess, active: Partial<Record<DailyGameId, string | undefined>>) {
  const forum = await GamesForumService.getConfig();
  const candidates: Partial<Record<DailyGameId | 'quiz', string>> = {
    enigme: active.enigme ?? forum.enigmeThreadId ?? undefined,
    bingo: active.bingo ?? forum.bingoThreadId ?? undefined,
    justePrix: active.justePrix ?? forum.justePrixThreadId ?? undefined,
    avalanche: active.avalanche ?? forum.avalancheThreadId ?? undefined,
    quiz: forum.quizThreadId ?? undefined,
  };
  const checked = await Promise.all(
    Object.entries(candidates).map(async ([game, threadId]) => [game, threadId, threadId ? await canView(threadId) : true] as const),
  );
  const threads: GamesSnapshot['threads'] = {};
  const allowed: Record<string, boolean> = {};
  for (const [game, threadId, ok] of checked) {
    allowed[game] = ok;
    if (threadId && ok) threads[game as DailyGameId | 'quiz'] = threadId;
  }
  return { threads, allowed };
}

export const ActivityGamesService = {
  async summary(client: Client, userId: string): Promise<GamesSummary> {
    const now = new Date();
    const guildId = getGuildId();
    const canView = channelAccess(client, userId, guildId);

    const [{ challenges, myProofs }, enigme, bingo, justePrix, avalanche, quiz, week, bets, results, myResults, account] = await Promise.all([
      challengesFor(userId, canView),
      enigmeSnapshot(userId),
      BingoRepository.get(),
      JustePrixRepository.get(),
      AvalancheRepository.get(),
      quizSnapshot(),
      ArcadeScheduleService.getCurrentWeek(),
      betsFor(now, canView),
      GameResultRepository.latest(RESULTS_LIMIT),
      GameResultRepository.latest(MY_RESULTS_LIMIT, userId),
      UserService.getUserByDiscordId(userId),
    ]);
    const { threads, allowed } = await gameAccess(canView, {
      enigme: enigme?.activeThreadId,
      bingo: bingo?.activeThreadId,
      justePrix: justePrix?.activeThreadId,
      avalanche: avalanche?.activeThreadId,
    });

    const partial: Omit<GamesSnapshot, 'names' | 'today'> = {
      now,
      guildId,
      userId,
      challenges,
      myProofs,
      arcade: {
        enigme: allowed.enigme ? enigme : null,
        bingo: allowed.bingo && bingo
          ? {
              activeThreadId: bingo.activeThreadId,
              running: bingo.activeTarget !== undefined && bingo.activeTarget !== null,
              activeStartedAt: bingo.activeStartedAt,
              guessers: bingo.activeGuessers ?? [],
              nextSpawnAt: bingo.nextSpawnAt,
            }
          : null,
        justePrix: allowed.justePrix && justePrix
          ? {
              activeThreadId: justePrix.activeThreadId,
              activeEndsAt: justePrix.activeEndsAt,
              guessers: Object.keys(justePrix.guesses ?? {}),
              nextSpawnAt: justePrix.nextSpawnAt,
            }
          : null,
        avalanche: allowed.avalanche && avalanche
          ? {
              activeThreadId: avalanche.activeThreadId,
              players: Object.keys(avalanche.players ?? {}),
              registrationEndsAt: avalanche.registrationEndsAt,
            }
          : null,
      },
      enigmeTypeLabels: ENIGME_TYPE_LABELS,
      enigmeMaxAttempts: ENIGME_MAX_ATTEMPTS,
      threads,
      week: { days: week.days, games: week.games },
      quiz: allowed.quiz ? quiz : null,
      bets,
      results: results.map(resultSnapshot),
      myResults: myResults.map(resultSnapshot),
      account: account ? { arcade: account.stats?.arcade, quiz: account.stats?.quiz } : null,
      odds: (bet, index) => BetService.getOddsMultiplier(bet as unknown as IBet, index),
    };

    const names = await users.namesOf(namedUserIds(partial));
    return buildGamesSummary({ ...partial, today: toParisDayYMD(now), names });
  },
};
