import type { BotClient } from '../../bot/client';
import { AvalancheRepository } from '../../features/arcade/avalanche/repositories/avalanche.repository';
import { AvalancheService } from '../../features/arcade/avalanche/services/avalanche.service';
import { BingoRepository } from '../../features/arcade/bingo/repositories/bingo.repository';
import { BingoService } from '../../features/arcade/bingo/services/bingo.service';
import { EnigmeRepository } from '../../features/arcade/enigme/repositories/enigme.repository';
import { EnigmeService } from '../../features/arcade/enigme/services/enigme.service';
import { JustePrixRepository } from '../../features/arcade/juste-prix/repositories/juste-prix.repository';
import { JustePrixService } from '../../features/arcade/juste-prix/services/juste-prix.service';
import { ArcadeScheduleService } from '../../features/arcade/schedule/services/arcade-schedule.service';
import { AppConfigService } from '../../features/discord/services/app-config.service';
import { GamesForumService } from '../../features/discord/services/games-forum.service';
import { gamesHubPanels } from '../../features/games-hub/services/games-hub.runtime';
import { QuizConfigRepository } from '../../features/quiz/repositories/quiz-config.repository';
import { QuizService } from '../../features/quiz/services/quiz.service';
import UserModel from '../../features/user/models/user.model';
import { WeeklyRecapService } from '../../shared/weekly-recap/weekly-recap.service';
import {
  ARCADE_GAME_KEYS,
  type AdminArcadeView,
  type AdminGameForumView,
  type AdminQuizView,
  type AdminResult,
  type ArcadeGameKey,
} from './admin-parity.types';

const isoOrNull = (value?: Date | string | null): string | null => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const optionalId = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

export async function loadQuizState(): Promise<AdminQuizView> {
  const config = await QuizConfigRepository.getOrCreate();
  const choices = config.activeThemeChoices ?? {};
  const answers = config.activeAnswers ?? {};

  const questions = (config.activeQuestions ?? []).map((q) => {
    const players = Object.entries(choices).filter(([, id]) => id === q.id);
    const answered = players.filter(([userId]) => answers[userId] !== undefined);
    return {
      id: q.id,
      theme: q.theme,
      subtheme: q.subtheme ?? null,
      question: q.question,
      choices: q.choices,
      answer: q.answer,
      image: q.image ?? null,
      picks: players.length,
      answered: answered.length,
      correct: answered.filter(([userId]) => answers[userId] === q.answer).length,
    };
  });

  return {
    active: questions.length > 0,
    activeUntil: isoOrNull(config.activeUntil),
    participants: Object.keys(choices).length,
    answered: Object.keys(answers).length,
    questions,
  };
}

export async function repostQuiz(client: BotClient): Promise<AdminResult> {
  const posted = await QuizService.repost(client);
  if (!posted) return { ok: false, status: 409, error: 'Aucun channel de spawn configuré' };
  return { ok: true, data: { ok: true } };
}

export async function revealQuiz(client: BotClient): Promise<void> {
  await QuizService.revealActive(client);
}

export async function loadArcadeState(): Promise<AdminArcadeView> {
  const appConfig = await AppConfigService.getOrCreateConfig();
  const arcade = (appConfig.features?.arcade ?? {}) as Record<string, { enabled?: boolean; stats?: { totalGames?: number } }>;
  const games = ARCADE_GAME_KEYS.map((key) => ({
    key,
    enabled: arcade[key]?.enabled ?? true,
    totalGames: arcade[key]?.stats?.totalGames ?? 0,
  }));

  const [bingoState, jpState, avalancheState, enigmeState, schedule] = await Promise.all([
    BingoRepository.get(),
    JustePrixRepository.get(),
    AvalancheRepository.get(),
    EnigmeRepository.get(),
    ArcadeScheduleService.getCurrentWeek(),
  ]);

  return {
    enabled: games.every((g) => g.enabled),
    games,
    schedule,
    bingo: {
      active: Boolean(bingoState?.activeThreadId),
      nextSpawnAt: isoOrNull(bingoState?.nextSpawnAt),
      guessCount: bingoState?.activeGuessers?.length ?? 0,
    },
    justePrix: {
      active: Boolean(jpState?.activeThreadId),
      endsAt: isoOrNull(jpState?.activeEndsAt),
      nextSpawnAt: isoOrNull(jpState?.nextSpawnAt),
      guessCount: Object.keys(jpState?.guesses ?? {}).length,
    },
    avalanche: {
      active: Boolean(avalancheState?.activeThreadId),
      registrationEndsAt: isoOrNull(avalancheState?.registrationEndsAt),
      playerCount: Object.keys(avalancheState?.players ?? {}).length,
      eliminatedCount: (avalancheState?.eliminatedNumbers ?? []).length,
    },
    enigme: {
      active: Boolean(enigmeState?.activeThreadId),
      type: enigmeState?.riddle?.type ?? null,
      endsAt: isoOrNull(enigmeState?.endsAt),
      nextSpawnAt: isoOrNull(enigmeState?.nextSpawnAt),
      solverCount: (enigmeState?.solvers ?? []).length,
      attemptCount: Object.keys(enigmeState?.attempts ?? {}).length,
    },
  };
}

export async function regenerateArcadeSchedule(client: BotClient): Promise<void> {
  await ArcadeScheduleService.regenerate(client);
  await gamesHubPanels(client).syncPublishedPanels();
}

export async function previewWeeklyRecap(client: BotClient): Promise<void> {
  const users = await UserModel.find({ 'stats.activityPoints': { $gt: 0 } })
    .sort({ 'stats.activityPoints': -1 })
    .limit(3)
    .select('discordId stats.activityPoints')
    .lean();
  await WeeklyRecapService.post(
    client,
    users.map((u) => ({ userId: u.discordId, points: u.stats.activityPoints ?? 0 })),
  );
}

export async function spawnBingo(client: BotClient): Promise<AdminResult> {
  const state = await BingoRepository.get();
  if (state?.activeThreadId) return { ok: false, status: 409, error: 'Un bingo est déjà en cours' };
  await BingoService.spawn(client);
  const after = await BingoRepository.get();
  if (!after?.activeThreadId) return { ok: false, status: 409, error: 'Spawn impossible (channel/post non configuré ?)' };
  return { ok: true, data: { ok: true } };
}

export async function spawnJustePrix(client: BotClient): Promise<AdminResult> {
  const state = await JustePrixRepository.get();
  if (state?.activeThreadId) return { ok: false, status: 409, error: 'Une manche est déjà en cours' };
  await JustePrixService.spawn(client);
  const after = await JustePrixRepository.get();
  if (!after?.activeThreadId) {
    return {
      ok: false,
      status: 409,
      error: "Spawn impossible : configure le forum des jeux (post 💰) et vérifie qu'il n'est pas trop tard (révélation 21h)",
    };
  }
  return { ok: true, data: { ok: true } };
}

export async function spawnAvalanche(client: BotClient): Promise<AdminResult> {
  const state = await AvalancheRepository.get();
  if (state?.activeThreadId) return { ok: false, status: 409, error: 'Une avalanche est déjà en cours' };
  await AvalancheService.spawn(client);
  const after = await AvalancheRepository.get();
  if (!after?.activeThreadId) {
    return {
      ok: false,
      status: 409,
      error: "Spawn impossible : configure le forum des jeux (post 🏔️) et vérifie qu'il n'est pas trop tard (inscriptions jusqu'à 13h)",
    };
  }
  return { ok: true, data: { ok: true } };
}

export async function spawnEnigme(client: BotClient): Promise<AdminResult> {
  const state = await EnigmeRepository.get();
  if (state?.activeThreadId) return { ok: false, status: 409, error: 'Une énigme est déjà en cours' };
  await EnigmeService.spawn(client);
  const after = await EnigmeRepository.get();
  if (!after?.activeThreadId) {
    return {
      ok: false,
      status: 409,
      error: "Spawn impossible : configure le forum des jeux (post 🧩) et vérifie qu'il n'est pas trop tard (révélation 21h)",
    };
  }
  return { ok: true, data: { ok: true } };
}

export async function resolveEnigme(client: BotClient): Promise<AdminResult> {
  const state = await EnigmeRepository.get();
  if (!state?.activeThreadId) return { ok: false, status: 409, error: 'Aucune énigme en cours' };
  await EnigmeService.resolve(client);
  return { ok: true, data: { ok: true } };
}

export async function toggleAllArcade(enabled: boolean): Promise<{ ok: true; enabled: boolean }> {
  const appConfig = await AppConfigService.getOrCreateConfig();
  if (!appConfig.features.arcade) appConfig.features.arcade = {} as any;
  const arcade = appConfig.features.arcade as any;
  for (const key of ARCADE_GAME_KEYS) {
    if (!arcade[key]) arcade[key] = { enabled, stats: { totalGames: 0 } };
    else arcade[key].enabled = enabled;
  }
  appConfig.markModified('features.arcade');
  await appConfig.save();
  return { ok: true, enabled };
}

export async function toggleArcadeGame(game: string): Promise<AdminResult<{ ok: true; enabled: boolean }>> {
  if (!ARCADE_GAME_KEYS.includes(game as ArcadeGameKey)) return { ok: false, status: 400, error: 'Jeu inconnu' };
  const appConfig = await AppConfigService.getOrCreateConfig();
  if (!appConfig.features.arcade) appConfig.features.arcade = {} as any;
  const arcade = appConfig.features.arcade as any;
  if (!arcade[game]) arcade[game] = { enabled: true, stats: { totalGames: 0 } };
  arcade[game].enabled = !arcade[game].enabled;
  appConfig.markModified('features.arcade');
  await appConfig.save();
  return { ok: true, data: { ok: true, enabled: arcade[game].enabled } };
}

export async function loadGameForum(client: BotClient): Promise<AdminGameForumView> {
  const config = await GamesForumService.getConfig();
  const guild = client.guilds.cache.get(process.env.GUILD_ID!);
  const name = (id?: string | null) => {
    if (!id || !guild) return null;
    const channel = guild.channels.cache.get(id);
    return channel ? channel.name : `(inconnu : ${id})`;
  };
  return {
    forumChannelId: config.forumId,
    forumName: name(config.forumId),
    quizThreadName: name(config.quizThreadId),
    bingoThreadName: name(config.bingoThreadId),
    arcadeThreadName: name(config.arcadeThreadId),
    justePrixThreadName: name(config.justePrixThreadId),
    avalancheThreadName: name(config.avalancheThreadId),
    enigmeThreadName: name(config.enigmeThreadId),
    announceChannelId: config.announceChannelId,
    announceChannelName: name(config.announceChannelId),
    scheduleChannelId: config.scheduleChannelId,
    scheduleChannelName: name(config.scheduleChannelId),
    pingRoleNames: Object.fromEntries(
      Object.entries(config.pingRoles).map(([k, id]) => [k, id ? guild?.roles.cache.get(id)?.name ?? '(inconnu)' : null]),
    ),
  };
}

export async function setupGameForum(client: BotClient, body: Record<string, unknown>): Promise<AdminResult> {
  try {
    await GamesForumService.setup(client, {
      announceChannelId: optionalId(body.announceChannelId),
      scheduleChannelId: optionalId(body.scheduleChannelId),
      forumChannelId: optionalId(body.forumChannelId),
    });
    return { ok: true, data: { ok: true } };
  } catch (err) {
    return { ok: false, status: 500, error: err instanceof Error ? err.message : 'Setup impossible' };
  }
}
