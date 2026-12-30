import type { BotClient } from '../../../../bot/client';
import { challengeServices } from '../../../../features/challenges/services/challenge.runtime';
import type { ChallengeServices } from '../../../../features/challenges/services/challenge.services';
import type {
  ActivityRolesView,
  AdminArcadeView,
  AdminChatGamingView,
  AdminFeaturesConfigView,
  AdminBingoAttemptsRepairView,
  AdminGameForumView,
  AdminPartyView,
  AdminPeakHuntersView,
  AdminPersonalityTestView,
  AdminQuizView,
  AdminResult,
  AdminUsersView,
  AdminVoiceView,
  EconomyOverviewView,
  PayrollConfigView,
  PayrollPreviewView,
} from '../../../admin/admin-parity.types';
import type { GuildMeta } from '../../../admin/admin-sections.types';
import {
  closePersonalityTest,
  createChatGamingGame,
  createPartyEvent,
  deleteChatGamingGame,
  deletePartyEvent,
  endPartyEvent,
  launchPersonalityTest,
  loadChatGamingAdmin,
  loadPartyAdmin,
  loadPersonalityTestAdmin,
  startPartyEvent,
  updateChatGamingGame,
  updatePartyEventImage,
} from '../../../admin/community';
import { loadEconomyOverview } from '../../../admin/economy';
import {
  loadArcadeState,
  applyBingoAttemptsRepair,
  loadGameForum,
  previewBingoAttemptsRepair,
  loadQuizState,
  previewWeeklyRecap,
  regenerateArcadeSchedule,
  repostQuiz,
  resolveEnigme,
  revealQuiz,
  setupGameForum,
  spawnAvalanche,
  spawnBingo,
  setBingoCooldown,
  spawnEnigme,
  spawnJustePrix,
  toggleAllArcade,
  toggleArcadeGame,
} from '../../../admin/games';
import { createGuildChannel, loadGuildMeta, type ChannelCreation } from '../../../admin/guild-meta';
import {
  loadActivityRoles,
  loadAdminUsers,
  loadPayrollConfig,
  previewPayroll,
  runWeeklyRotation,
  updateActivityRoles,
  updatePayrollConfig,
} from '../../../admin/members';
import {
  forcePeakHuntersSpawn,
  givePeakHuntersExpeditions,
  loadPeakHuntersState,
  togglePeakHunters,
} from '../../../admin/peak-hunters';
import {
  addVoiceJoinChannel,
  loadFeaturesConfig,
  loadVoiceAdmin,
  removeVoiceJoinChannel,
  updateFeatureConfig,
  updateVoiceAdmin,
} from '../../../admin/settings';
import { gamesHubRouteDeps, type GamesHubRouteDeps } from '../../games-hub.route';
import { refugeRouteDeps, type RefugeRouteDeps } from '../../refuge.route';
import { christmasGiftRouteDeps, type ChristmasGiftRouteDeps } from '../../christmas-gift.route';
import { rocketLeagueRouteDeps, type RocketLeagueRouteDeps } from '../../rocket-league.route';
import { quizReportsRouteDeps, type QuizReportsRouteDeps } from '../../quiz-reports.route';
import type { TcgCatalogService } from '../../../../features/tcg/services/tcg-catalog.service';
import type { TcgTransitionService } from '../../../../features/tcg/services/tcg-transition.service';
import { tcgCatalog, tcgTransition } from '../../../../features/tcg/services/tcg.runtime';
import type { TcgBoosterCatalogService } from '../../../../features/tcg/services/tcg-booster-catalog.service';
import { tcgBoosterCatalog } from '../../../../features/tcg/services/tcg-boosters.runtime';
import { tcgTradeLog } from '../../../../features/tcg/services/tcg-trades.runtime';
import type { TcgIllustrationStudioService } from '../../../../features/tcg/services/tcg-illustration-studio.service';
import { tcgIllustrationStudio } from '../../../../features/tcg/services/tcg-illustration.runtime';
import type { TcgTradeLogEntry } from '../../../../features/tcg/tcg.types';

export interface GuildAdminDeps {
  meta: () => GuildMeta | null;
  createChannel: (body: { name?: unknown; type?: unknown }) => Promise<ChannelCreation>;
}

export interface MembersAdminDeps {
  users: (sort: unknown, limit: unknown) => Promise<AdminUsersView>;
  economy: (days: unknown) => Promise<EconomyOverviewView>;
  payroll: () => Promise<PayrollConfigView>;
  updatePayroll: (body: Record<string, unknown>) => Promise<void>;
  previewPayroll: (query: Record<string, unknown>) => Promise<PayrollPreviewView>;
  activityRoles: () => Promise<ActivityRolesView>;
  updateActivityRoles: (body: Record<string, unknown>) => Promise<void>;
  runWeeklyRotation: () => Promise<void>;
}

export interface GamesAdminDeps {
  quiz: () => Promise<AdminQuizView>;
  repostQuiz: () => Promise<AdminResult>;
  revealQuiz: () => Promise<void>;
  arcade: () => Promise<AdminArcadeView>;
  regenerateSchedule: () => Promise<void>;
  previewRecap: () => Promise<void>;
  spawnBingo: () => Promise<AdminResult>;
  setBingoCooldown: (seconds: unknown) => Promise<AdminResult<{ ok: true; cooldownSeconds: number }>>;
  previewBingoAttemptsRepair: () => Promise<AdminBingoAttemptsRepairView>;
  applyBingoAttemptsRepair: (confirmed: { userId: string; before: number }[]) => Promise<AdminBingoAttemptsRepairView>;
  spawnJustePrix: () => Promise<AdminResult>;
  spawnAvalanche: () => Promise<AdminResult>;
  spawnEnigme: () => Promise<AdminResult>;
  resolveEnigme: () => Promise<AdminResult>;
  toggleAllArcade: (enabled: boolean) => Promise<{ ok: true; enabled: boolean }>;
  toggleArcadeGame: (game: string) => Promise<AdminResult<{ ok: true; enabled: boolean }>>;
  gameForum: () => Promise<AdminGameForumView>;
  setupGameForum: (body: Record<string, unknown>) => Promise<AdminResult>;
}

export interface PeakHuntersAdminDeps {
  overview: () => Promise<AdminPeakHuntersView>;
  toggle: () => Promise<{ ok: true; enabled: boolean }>;
  spawn: () => Promise<AdminResult>;
  giveExpeditions: (tier: unknown, amount: unknown) => Promise<AdminResult<{ ok: true; count: number }>>;
}

export interface CommunityAdminDeps {
  party: () => Promise<AdminPartyView>;
  createParty: (body: Record<string, unknown>, actorId?: string) => Promise<AdminResult>;
  startParty: (id: string) => Promise<AdminResult>;
  endParty: (id: string, body: Record<string, unknown>) => Promise<AdminResult>;
  updatePartyImage: (id: string, image: unknown) => Promise<AdminResult>;
  deleteParty: (id: string) => Promise<AdminResult>;
  chatGaming: () => Promise<AdminChatGamingView>;
  createChatGamingGame: (body: Record<string, unknown>) => Promise<AdminResult>;
  updateChatGamingGame: (id: string, body: Record<string, unknown>) => Promise<AdminResult>;
  deleteChatGamingGame: (id: string) => Promise<void>;
  personalityTest: () => Promise<AdminPersonalityTestView>;
  launchPersonalityTest: (subject: unknown) => Promise<AdminResult>;
  closePersonalityTest: (testId: unknown) => Promise<AdminResult>;
}

export interface SettingsAdminDeps {
  config: () => Promise<AdminFeaturesConfigView>;
  updateFeature: (feature: string, body: Record<string, unknown>) => Promise<AdminResult>;
  voice: () => Promise<AdminVoiceView>;
  updateVoice: (body: Record<string, unknown>) => Promise<void>;
  addJoinChannel: (channelId: unknown) => Promise<AdminResult>;
  removeJoinChannel: (id: string) => Promise<void>;
}

export interface TcgAdminDeps {
  guildId: () => string | null;
  catalog: Pick<TcgCatalogService, 'workshop' | 'setCards' | 'createSet' | 'updateSet' | 'createCard' | 'updateCard' | 'deleteCard' | 'uploadImage' | 'saveOverlay' | 'saveStyle'>;
  transition: Pick<TcgTransitionService, 'preview' | 'activate'>;
  boosters: Pick<TcgBoosterCatalogService, 'list' | 'create' | 'update' | 'remove' | 'updateConfig'>;
  tradeLog: (guildId: string) => Promise<TcgTradeLogEntry[]>;
  illustrations: TcgIllustrationStudioService;
}

export interface ActivityAdminServices {
  guild: GuildAdminDeps;
  refuge: RefugeRouteDeps;
  christmasGift: ChristmasGiftRouteDeps;
  gamesHub: GamesHubRouteDeps;
  challenges: () => ChallengeServices;
  rocketLeague: RocketLeagueRouteDeps;
  members: MembersAdminDeps;
  games: GamesAdminDeps;
  quizReports: QuizReportsRouteDeps;
  peakHunters: PeakHuntersAdminDeps;
  community: CommunityAdminDeps;
  settings: SettingsAdminDeps;
  tcg: TcgAdminDeps;
}

export function activityAdminServices(client: BotClient): ActivityAdminServices {
  return {
    guild: { meta: () => loadGuildMeta(client), createChannel: (body) => createGuildChannel(client, body) },
    refuge: refugeRouteDeps(client),
    christmasGift: christmasGiftRouteDeps(client),
    gamesHub: gamesHubRouteDeps(client),
    challenges: challengeServices,
    rocketLeague: rocketLeagueRouteDeps(),
    members: {
      users: loadAdminUsers,
      economy: loadEconomyOverview,
      payroll: loadPayrollConfig,
      updatePayroll: updatePayrollConfig,
      previewPayroll,
      activityRoles: () => loadActivityRoles(client),
      updateActivityRoles,
      runWeeklyRotation: () => runWeeklyRotation(client),
    },
    games: {
      quiz: loadQuizState,
      repostQuiz: () => repostQuiz(client),
      revealQuiz: () => revealQuiz(client),
      arcade: loadArcadeState,
      regenerateSchedule: () => regenerateArcadeSchedule(client),
      previewRecap: () => previewWeeklyRecap(client),
      spawnBingo: () => spawnBingo(client),
      setBingoCooldown,
      previewBingoAttemptsRepair: () => previewBingoAttemptsRepair(client),
      applyBingoAttemptsRepair: (confirmed) => applyBingoAttemptsRepair(client, confirmed),
      spawnJustePrix: () => spawnJustePrix(client),
      spawnAvalanche: () => spawnAvalanche(client),
      spawnEnigme: () => spawnEnigme(client),
      resolveEnigme: () => resolveEnigme(client),
      toggleAllArcade,
      toggleArcadeGame,
      gameForum: () => loadGameForum(client),
      setupGameForum: (body) => setupGameForum(client, body),
    },
    quizReports: quizReportsRouteDeps(client),
    peakHunters: {
      overview: () => loadPeakHuntersState(client),
      toggle: togglePeakHunters,
      spawn: () => forcePeakHuntersSpawn(client),
      giveExpeditions: givePeakHuntersExpeditions,
    },
    community: {
      party: () => loadPartyAdmin(client),
      createParty: (body, actorId) => createPartyEvent(client, body, actorId),
      startParty: (id) => startPartyEvent(client, id),
      endParty: (id, body) => endPartyEvent(client, id, body),
      updatePartyImage: (id, image) => updatePartyEventImage(client, id, image),
      deleteParty: (id) => deletePartyEvent(client, id),
      chatGaming: loadChatGamingAdmin,
      createChatGamingGame: (body) => createChatGamingGame(client, body),
      updateChatGamingGame: (id, body) => updateChatGamingGame(client, id, body),
      deleteChatGamingGame: (id) => deleteChatGamingGame(client, id),
      personalityTest: loadPersonalityTestAdmin,
      launchPersonalityTest: (subject) => launchPersonalityTest(client, subject),
      closePersonalityTest,
    },
    settings: {
      config: loadFeaturesConfig,
      updateFeature: updateFeatureConfig,
      voice: () => loadVoiceAdmin(client),
      updateVoice: updateVoiceAdmin,
      addJoinChannel: (channelId) => addVoiceJoinChannel(client, channelId),
      removeJoinChannel: removeVoiceJoinChannel,
    },
    tcg: { guildId: () => process.env.GUILD_ID ?? null, catalog: tcgCatalog(), transition: tcgTransition(client), boosters: tcgBoosterCatalog(), tradeLog: tcgTradeLog(client), illustrations: tcgIllustrationStudio() },
  };
}
