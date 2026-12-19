import { AvalancheRepository } from '../../features/arcade/avalanche/repositories/avalanche.repository';
import { BingoRepository } from '../../features/arcade/bingo/repositories/bingo.repository';
import { ENIGME_MAX_ATTEMPTS } from '../../features/arcade/enigme/constants/enigme.constants';
import { EnigmeRepository } from '../../features/arcade/enigme/repositories/enigme.repository';
import { ENIGME_TYPE_LABELS } from '../../features/arcade/enigme/services/enigme-bank.service';
import { JustePrixRepository } from '../../features/arcade/juste-prix/repositories/juste-prix.repository';
import { GameResultRepository } from '../../features/arcade/results/repositories/game-result.repository';
import type { GameResult, ResultGame } from '../../features/arcade/results/models/game-result.model';
import { ArcadeScheduleService } from '../../features/arcade/schedule/services/arcade-schedule.service';
import { BetRepository } from '../../features/bet/repositories/bet.repository';
import { BetService } from '../../features/bet/services/bet.service';
import type { IBet } from '../../features/bet/models/bet.model';
import { ChallengeRepository } from '../../features/challenges/repositories/challenge.repository';
import { ChallengeProofRepository } from '../../features/challenges/repositories/challenge-proof.repository';
import type { ChallengeRecord } from '../../features/challenges/challenge.types';
import { GamesForumService } from '../../features/discord/services/games-forum.service';
import { QuizConfigRepository } from '../../features/quiz/repositories/quiz-config.repository';
import { UserRepository } from '../../features/user/services/user.repository';
import { UserService } from '../../features/user/services/user.service';
import { toParisDayYMD } from '../time/day-split';
import type {
  BetOverview,
  EnigmeOverview,
  GamesOverviewSnapshot,
  OverviewGameId,
  QuizOverview,
  ResultOverview,
} from './games-overview';

const BETS_SETTLED_DAYS = 7;
const BETS_LIMIT = 12;
const RESULTS_LIMIT = 8;
const MY_RESULTS_LIMIT = 5;
const RESULT_GAMES: ResultGame[] = ['enigme', 'bingo', 'justePrix', 'avalanche'];

const users = new UserRepository();

export type ChannelAccess = (channelId: string | null | undefined) => Promise<boolean>;

async function visible<T>(items: T[], channelOf: (item: T) => string | null | undefined, canView: ChannelAccess): Promise<T[]> {
  const allowed = await Promise.all(items.map(item => canView(channelOf(item))));
  return items.filter((_, index) => allowed[index]);
}

async function enigmeOverview(userId: string): Promise<EnigmeOverview | null> {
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

async function quizOverview(): Promise<QuizOverview | null> {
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

function betOverview(bet: IBet & { _id: unknown; updatedAt?: Date }, now: Date): BetOverview {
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

async function betsFor(now: Date, canView: ChannelAccess): Promise<BetOverview[]> {
  const since = new Date(now.getTime() - BETS_SETTLED_DAYS * 86_400_000);
  const bets = await BetRepository.listCurrentAndSettledSince(since);
  const allowed = await visible(bets, bet => bet.channelId, canView);
  const active = allowed.filter(bet => bet.status === 'open' || bet.status === 'locked');
  const settled = allowed.filter(bet => bet.status !== 'open' && bet.status !== 'locked').slice(0, Math.max(0, BETS_LIMIT - active.length));
  return [...active, ...settled].map(bet => betOverview(bet as IBet & { _id: unknown; updatedAt?: Date }, now));
}

const resultOverview = (result: GameResult): ResultOverview => ({ game: result.game as OverviewGameId, userId: result.userId, rank: result.rank, at: result.at });

async function gameAccess(canView: ChannelAccess, active: Partial<Record<OverviewGameId, string | undefined>>) {
  const forum = await GamesForumService.getConfig();
  const candidates: Partial<Record<OverviewGameId | 'quiz', string>> = {
    enigme: active.enigme ?? forum.enigmeThreadId ?? undefined,
    bingo: active.bingo ?? forum.bingoThreadId ?? undefined,
    justePrix: active.justePrix ?? forum.justePrixThreadId ?? undefined,
    avalanche: active.avalanche ?? forum.avalancheThreadId ?? undefined,
    quiz: forum.quizThreadId ?? undefined,
  };
  const checked = await Promise.all(
    Object.entries(candidates).map(async ([game, threadId]) => [game, threadId, threadId ? await canView(threadId) : true] as const),
  );
  const threads: GamesOverviewSnapshot['threads'] = {};
  const allowed: Record<string, boolean> = {};
  for (const [game, threadId, ok] of checked) {
    allowed[game] = ok;
    if (threadId && ok) threads[game as OverviewGameId | 'quiz'] = threadId;
  }
  return { threads, allowed };
}

/** Les joueurs à nommer : contributeurs, résolveurs déjà annoncés dans le fil, vainqueurs. Jamais les autres parieurs. */
function namedIds(partial: Omit<GamesOverviewSnapshot, 'names' | 'today'>): string[] {
  const ids = new Set<string>();
  for (const challenge of partial.challenges) for (const c of challenge.contributions) ids.add(c.userId);
  for (const solver of partial.arcade.enigme?.solvers ?? []) ids.add(solver.userId);
  for (const result of [...partial.results, ...partial.myResults]) ids.add(result.userId);
  return [...ids];
}

export async function loadGamesOverview(guildId: string, userId: string, canView: ChannelAccess, now = new Date()): Promise<GamesOverviewSnapshot> {
  const [{ challenges, myProofs }, enigme, bingo, justePrix, avalanche, quiz, week, bets, account] = await Promise.all([
    challengesFor(userId, canView),
    enigmeOverview(userId),
    BingoRepository.get(),
    JustePrixRepository.get(),
    AvalancheRepository.get(),
    quizOverview(),
    ArcadeScheduleService.getCurrentWeek(),
    betsFor(now, canView),
    UserService.getUserByDiscordId(userId),
  ]);
  const { threads, allowed } = await gameAccess(canView, {
    enigme: enigme?.activeThreadId,
    bingo: bingo?.activeThreadId,
    justePrix: justePrix?.activeThreadId,
    avalanche: avalanche?.activeThreadId,
  });
  const allowedGames = RESULT_GAMES.filter(game => allowed[game]);
  const [results, myResults] = await Promise.all([
    GameResultRepository.latest(RESULTS_LIMIT, undefined, allowedGames),
    GameResultRepository.latest(MY_RESULTS_LIMIT, userId, allowedGames),
  ]);

  const partial: Omit<GamesOverviewSnapshot, 'names' | 'today'> = {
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
    results: results.filter(result => allowed[result.game]).map(resultOverview),
    myResults: myResults.filter(result => allowed[result.game]).map(resultOverview),
    account: account ? { arcade: account.stats?.arcade, quiz: account.stats?.quiz } : null,
    odds: (bet, index) => BetService.getOddsMultiplier(bet as unknown as IBet, index),
  };

  const names = await users.namesOf(namedIds(partial));
  return { ...partial, today: toParisDayYMD(now), names };
}
