import type { ChallengeRecord, ProofRecord } from '../../challenges/challenge.types';
import { closureFor, finalPlan, isCompleted, lastSafeDay, memberTotals } from '../../challenges/services/relay.rules';
import type {
  BetCard,
  BetStatus,
  ChallengeCard,
  ChallengeMemberStatus,
  DailyGameCard,
  DailyGameId,
  DiscordLink,
  GameResultCard,
  GamesSummary,
  QuizCard,
  QuizStatsCard,
  WeekDay,
} from '../games.types';
import { toParisDayYMD } from '../../../shared/time/day-split';
import { gameScores, SERVER_GAMES } from './game-scores';

const TOP_CONTRIBUTORS = 5;
const RECENT_RESULTS = 8;
const MY_RECENT_WINS = 5;

export interface EnigmeSnapshot {
  activeThreadId?: string;
  riddleType?: string;
  startedAt?: Date;
  endsAt?: Date;
  nextSpawnAt?: Date;
  /** Sans `at` ni `durationMs` : l'heure de résolution et le chrono restent secrets jusqu'à la révélation. */
  solvers: { userId: string; usedHint: boolean }[];
  me: { opened: boolean; attemptsUsed: number; hintTaken: boolean };
}

/** Les secrets des jeux (nombre à trouver, propositions, numéros choisis) n'entrent jamais ici : seulement qui joue. */
export interface BingoSnapshot {
  activeThreadId?: string;
  running: boolean;
  activeStartedAt?: Date;
  guessers: string[];
  nextSpawnAt?: Date;
}

export interface JustePrixSnapshot {
  activeThreadId?: string;
  activeEndsAt?: Date;
  guessers: string[];
  nextSpawnAt?: Date;
}

export interface AvalancheSnapshot {
  activeThreadId?: string;
  players: string[];
  registrationEndsAt?: Date;
}

export interface QuizSnapshot {
  enabled: boolean;
  activeUntil?: Date;
  activeQuestions: { id: string; theme?: string }[];
  activeThemeChoices: Record<string, string>;
  activeAnswers: Record<string, number>;
}

export interface BetSnapshot {
  id: string;
  title: string;
  status: string;
  channelId: string;
  messageId: string;
  options: { name: string; totalAmount: number; entryCount: number }[];
  entries: { userId: string; optionIndex: number; amount: number }[];
  winnerIndex?: number;
  rakePercent: number;
  updatedAt: Date;
}

export interface ResultSnapshot {
  game: DailyGameId;
  userId: string;
  rank: number;
  at: Date;
}

export interface GamesSnapshot {
  now: Date;
  today: string;
  guildId: string;
  userId: string;
  challenges: ChallengeRecord[];
  myProofs: ProofRecord[];
  arcade: {
    enigme: EnigmeSnapshot | null;
    bingo: BingoSnapshot | null;
    justePrix: JustePrixSnapshot | null;
    avalanche: AvalancheSnapshot | null;
  };
  enigmeTypeLabels: Record<string, string>;
  enigmeMaxAttempts: number;
  threads: Partial<Record<DailyGameId | 'quiz', string>>;
  week: { days: string[]; games: Record<string, DailyGameId> };
  quiz: QuizSnapshot | null;
  bets: BetSnapshot[];
  results: ResultSnapshot[];
  myResults: ResultSnapshot[];
  account: { arcade?: object; quiz?: Partial<{ streak: number; bestStreak: number; totalCorrect: number; totalAnswered: number; weeklyCorrect: number }> } | null;
  names: ReadonlyMap<string, string>;
  odds: (bet: BetSnapshot, optionIndex: number) => number;
}

/** Les joueurs à nommer : contributeurs, résolveurs déjà annoncés dans le fil, vainqueurs. Jamais les autres parieurs. */
export function namedUserIds(snapshot: Omit<GamesSnapshot, 'names' | 'today'>): string[] {
  const ids = new Set<string>();
  for (const challenge of snapshot.challenges) for (const c of challenge.contributions) ids.add(c.userId);
  for (const solver of snapshot.arcade.enigme?.solvers ?? []) ids.add(solver.userId);
  for (const result of [...snapshot.results, ...snapshot.myResults]) ids.add(result.userId);
  return [...ids];
}

const PLAYER = 'Joueur';

function channelLink(guildId: string, channelId: string | null | undefined, label: string, messageId?: string): DiscordLink | null {
  if (!channelId) return null;
  return { url: `https://discord.com/channels/${guildId}/${channelId}${messageId ? `/${messageId}` : ''}`, label };
}

function memberStatus(challenge: ChallengeRecord, myProofs: ProofRecord[], snapshot: GamesSnapshot): ChallengeMemberStatus {
  if (isCompleted(challenge.state)) return { kind: 'completed' };
  const pending = myProofs
    .filter(p => p.challengeId === challenge.id && (p.status === 'pending' || p.status === 'validating'))
    .sort((a, b) => a.day.localeCompare(b.day));
  if (pending.length) return { kind: 'pending', day: pending[0].day };

  const closure = closureFor(challenge, challenge.state, challenge.contributions, { userId: snapshot.userId, day: snapshot.today });
  if (closure?.status === 'ineligible') return { kind: 'cooldown', eligibleFrom: closure.eligibleFrom };
  if (closure?.reason === 'completed') return { kind: 'completed' };
  if (closure?.reason === 'day-done') {
    const by = challenge.contributions.find(c => c.day === challenge.state.lastValidatedDay)?.userId;
    return { kind: 'day-done', byName: by ? snapshot.names.get(by) ?? PLAYER : null };
  }
  return { kind: 'open', target: challenge.state.currentTarget };
}

function challengeCard(challenge: ChallengeRecord, snapshot: GamesSnapshot): ChallengeCard {
  const { state } = challenge;
  const totals = memberTotals(challenge.contributions, challenge.milestoneAwards);
  const mine = totals.find(t => t.userId === snapshot.userId);
  const reached = new Map(challenge.milestoneAwards.map(a => [a.target, a.day]));

  return {
    id: challenge.id,
    title: challenge.title,
    rules: challenge.rules,
    unit: challenge.unit,
    firstTarget: challenge.firstTarget,
    increment: challenge.increment,
    finalTarget: challenge.finalTarget,
    currentTarget: state.currentTarget,
    streak: state.streak,
    totalTiers: finalPlan(challenge)?.tiers ?? null,
    record: state.recordTarget !== null && state.recordDay ? { target: state.recordTarget, streak: state.recordStreak, day: state.recordDay } : null,
    completedDay: state.completedDay,
    safeUntil: lastSafeDay(challenge, state),
    rewardAmount: challenge.rewardAmount,
    proofKinds: [...challenge.proofKinds],
    cooldownDays: challenge.playerCooldownDays,
    resetAfterMissedDays: challenge.resetAfterMissedDays,
    recapTime: challenge.recapTime,
    proofOnlyThread: challenge.proofOnlyThread,
    milestones: challenge.milestones.map(m => ({ target: m.target, money: m.reward.money, reachedDay: reached.get(m.target) ?? null })),
    contributors: totals.slice(0, TOP_CONTRIBUTORS).map(t => ({ userId: t.userId, name: snapshot.names.get(t.userId) ?? PLAYER, tiers: t.tiers })),
    contributorCount: totals.length,
    me: { status: memberStatus(challenge, snapshot.myProofs, snapshot), tiers: mine?.tiers ?? 0, earned: mine?.earned ?? 0 },
    thread: channelLink(snapshot.guildId, challenge.discord.threadId, 'Fil des preuves'),
  };
}

const time = (date: Date | undefined) => (date ? new Date(date).getTime() : null);
const isFuture = (date: Date | undefined, now: Date): date is Date => {
  const value = time(date);
  return value !== null && value > now.getTime();
};

interface GameState {
  phase: 'upcoming' | 'live' | null;
  startsAt: number | null;
  endsAt: number | null;
  players: number | null;
  joined: boolean;
}

function enigmeState(enigme: EnigmeSnapshot | null, snapshot: GamesSnapshot): GameState {
  const { now, userId } = snapshot;
  if (enigme?.activeThreadId && enigme.riddleType && (!enigme.endsAt || isFuture(enigme.endsAt, now))) {
    return {
      phase: 'live',
      startsAt: time(enigme.startedAt),
      endsAt: time(enigme.endsAt),
      players: null,
      joined: enigme.me.opened || enigme.me.attemptsUsed > 0 || enigme.solvers.some(s => s.userId === userId),
    };
  }
  return { phase: isFuture(enigme?.nextSpawnAt, now) ? 'upcoming' : null, startsAt: time(enigme?.nextSpawnAt), endsAt: null, players: null, joined: false };
}

function bingoState(bingo: BingoSnapshot | null, { now, userId }: GamesSnapshot): GameState {
  if (bingo?.activeThreadId && bingo.running) {
    const guessers = new Set(bingo.guessers);
    return { phase: 'live', startsAt: time(bingo.activeStartedAt), endsAt: null, players: guessers.size, joined: guessers.has(userId) };
  }
  return { phase: isFuture(bingo?.nextSpawnAt, now) ? 'upcoming' : null, startsAt: time(bingo?.nextSpawnAt), endsAt: null, players: null, joined: false };
}

function justePrixState(game: JustePrixSnapshot | null, { now, userId }: GamesSnapshot): GameState {
  if (game?.activeThreadId && isFuture(game.activeEndsAt, now)) {
    return { phase: 'live', startsAt: null, endsAt: time(game.activeEndsAt), players: game.guessers.length, joined: game.guessers.includes(userId) };
  }
  return { phase: isFuture(game?.nextSpawnAt, now) ? 'upcoming' : null, startsAt: time(game?.nextSpawnAt), endsAt: null, players: null, joined: false };
}

function avalancheState(game: AvalancheSnapshot | null, { now, userId }: GamesSnapshot): GameState {
  if (!game?.activeThreadId) return { phase: null, startsAt: null, endsAt: null, players: null, joined: false };
  return {
    phase: 'live',
    startsAt: null,
    endsAt: isFuture(game.registrationEndsAt, now) ? time(game.registrationEndsAt) : null,
    players: game.players.length,
    joined: game.players.includes(userId),
  };
}

function enigmeLive(enigme: EnigmeSnapshot, snapshot: GamesSnapshot): DailyGameCard['enigme'] {
  const { userId, names } = snapshot;
  return {
    typeLabel: snapshot.enigmeTypeLabels[enigme.riddleType ?? ''] ?? 'Énigme',
    maxAttempts: snapshot.enigmeMaxAttempts,
    solvers: enigme.solvers.map(s => ({ name: names.get(s.userId) ?? PLAYER, usedHint: s.usedHint })),
    me: { ...enigme.me, solved: enigme.solvers.some(s => s.userId === userId) },
  };
}

function dailyGames(snapshot: GamesSnapshot): DailyGameCard[] {
  const { arcade, today } = snapshot;
  const scheduled = snapshot.week.games[today] ?? null;
  const states: Record<DailyGameId, GameState> = {
    enigme: enigmeState(arcade.enigme, snapshot),
    bingo: bingoState(arcade.bingo, snapshot),
    justePrix: justePrixState(arcade.justePrix, snapshot),
    avalanche: avalancheState(arcade.avalanche, snapshot),
  };
  const finishedToday = new Set(snapshot.results.filter(r => toParisDayYMD(r.at) === today).map(r => r.game));

  return SERVER_GAMES.filter(game => states[game.id].phase || game.id === scheduled).map(game => {
    const state = states[game.id];
    const phase = state.phase ?? (finishedToday.has(game.id) ? 'finished' : 'idle');
    return {
      id: game.id,
      label: game.label,
      emoji: game.emoji,
      scheduledToday: game.id === scheduled,
      phase,
      startsAt: state.startsAt,
      endsAt: state.endsAt,
      players: state.players,
      joined: state.joined,
      thread: channelLink(snapshot.guildId, snapshot.threads[game.id], 'Ouvrir le fil'),
      enigme: game.id === 'enigme' && phase === 'live' && arcade.enigme ? enigmeLive(arcade.enigme, snapshot) : null,
    };
  });
}

function quizCard(quiz: GamesSnapshot['quiz'], snapshot: GamesSnapshot): QuizCard | null {
  if (!quiz?.enabled) return null;
  const live = quiz.activeQuestions.length > 0 && isFuture(quiz.activeUntil, snapshot.now);
  const picks = Object.values(quiz.activeThemeChoices ?? {});
  const myPick = quiz.activeThemeChoices?.[snapshot.userId];
  return {
    live,
    endsAt: live ? time(quiz.activeUntil) : null,
    themes: live ? quiz.activeQuestions.map(q => ({ name: q.theme ?? 'Thème', players: picks.filter(id => id === q.id).length })) : [],
    answers: live ? Object.keys(quiz.activeAnswers ?? {}).length : 0,
    thread: channelLink(snapshot.guildId, snapshot.threads.quiz, 'Ouvrir le fil'),
    me: {
      theme: live && myPick ? quiz.activeQuestions.find(q => q.id === myPick)?.theme ?? null : null,
      answered: live && quiz.activeAnswers?.[snapshot.userId] !== undefined,
    },
  };
}

const BET_STATUSES: BetStatus[] = ['open', 'locked', 'closed', 'refunded'];
const BET_ORDER: Record<BetStatus, number> = { open: 0, locked: 1, closed: 2, refunded: 3 };

function betCard(bet: BetSnapshot, snapshot: GamesSnapshot): BetCard | null {
  const status = BET_STATUSES.find(s => s === bet.status);
  if (!status) return null;
  const mine = bet.entries.find(e => e.userId === snapshot.userId);
  return {
    id: bet.id,
    title: bet.title,
    status,
    pot: bet.options.reduce((sum, o) => sum + o.totalAmount, 0),
    options: bet.options.map((o, index) => ({
      name: o.name,
      total: o.totalAmount,
      entries: o.entryCount,
      odds: Math.round(snapshot.odds(bet, index) * 100) / 100,
      winner: status === 'closed' && bet.winnerIndex === index,
    })),
    mine: mine ? { option: bet.options[mine.optionIndex]?.name ?? '?', amount: mine.amount } : null,
    updatedAt: time(bet.updatedAt) ?? snapshot.now.getTime(),
    link: channelLink(snapshot.guildId, bet.channelId, 'Voir le pari', bet.messageId),
  };
}

function resultCard(result: ResultSnapshot, names: ReadonlyMap<string, string>): GameResultCard {
  return { game: result.game, name: names.get(result.userId) ?? PLAYER, rank: result.rank, at: new Date(result.at).getTime() };
}

function quizStats(account: GamesSnapshot['account']): QuizStatsCard {
  const quiz = account?.quiz ?? {};
  return {
    answered: quiz.totalAnswered ?? 0,
    correct: quiz.totalCorrect ?? 0,
    streak: quiz.streak ?? 0,
    bestStreak: quiz.bestStreak ?? 0,
    weeklyCorrect: quiz.weeklyCorrect ?? 0,
  };
}

function week(snapshot: GamesSnapshot): WeekDay[] {
  return snapshot.week.days.map(day => ({ day, game: snapshot.week.games[day] ?? null }));
}

/**
 * Ce que l'Activity montre des jeux et challenges : uniquement ce que Discord affiche déjà publiquement,
 * plus l'état personnel du membre. Ni question, ni réponse, ni indice, ni chrono, ni pièce jointe de preuve.
 */
export function buildGamesSummary(snapshot: GamesSnapshot): GamesSummary {
  return {
    today: snapshot.today,
    challenges: snapshot.challenges.filter(c => c.status === 'published').map(c => challengeCard(c, snapshot)),
    daily: dailyGames(snapshot),
    week: week(snapshot),
    quiz: quizCard(snapshot.quiz, snapshot),
    bets: snapshot.bets
      .map(bet => betCard(bet, snapshot))
      .filter((card): card is BetCard => card !== null)
      .sort((a, b) => BET_ORDER[a.status] - BET_ORDER[b.status] || b.updatedAt - a.updatedAt),
    recent: snapshot.results.slice(0, RECENT_RESULTS).map(r => resultCard(r, snapshot.names)),
    me: {
      games: gameScores(snapshot.account?.arcade),
      quiz: quizStats(snapshot.account),
      recentWins: snapshot.myResults.slice(0, MY_RECENT_WINS).map(r => resultCard(r, snapshot.names)),
    },
  };
}
