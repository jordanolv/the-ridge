import { PermissionFlagsBits, type Guild, type GuildMember } from 'discord.js';
import type { BotClient } from '../../bot/client';
import { ENIGME_MAX_ATTEMPTS } from '../../features/arcade/enigme/constants/enigme.constants';
import { EnigmeRepository } from '../../features/arcade/enigme/repositories/enigme.repository';
import { ChallengeProofRepository } from '../../features/challenges/repositories/challenge-proof.repository';
import { ChallengeRepository } from '../../features/challenges/repositories/challenge.repository';
import { closureFor, isCompleted, parisDay } from '../../features/challenges/services/relay.rules';
import { AppConfigService } from '../../features/discord/services/app-config.service';
import PayrollConfigModel from '../../features/payroll/models/payroll-config.model';
import { FRAGMENTS_PER_EXPEDITION } from '../../features/peak-hunters/constants/peak-hunters.constants';
import { PeakHuntersConfigRepository } from '../../features/peak-hunters/repositories/peak-hunters-config.repository';
import { UserMountainsRepository } from '../../features/peak-hunters/repositories/user-mountains.repository';
import { MountainService } from '../../features/peak-hunters/services/mountain.service';
import QuizConfigModel from '../../features/quiz/models/quiz-config.model';
import RlConfigModel, { RL_CONFIG_KEY } from '../../features/rocket-league/models/rl-config.model';
import { RlLinkRepository } from '../../features/rocket-league/repositories/rl-link.repository';
import { RlTournamentRepository } from '../../features/rocket-league/repositories/rl-tournament.repository';
import { primeToken } from '../../features/rocket-league/services/prime.client';
import { PACK_WEEKLY_BUDGET } from '../../features/shop/catalog';
import { PackBudgetRepository } from '../../features/shop/repositories/pack-budget.repository';
import { ShopRentalRepository } from '../../features/shop/repositories/shop-rental.repository';
import { UserService } from '../../features/user/services/user.service';
import { xpProgress } from '../../features/user/services/xp-progress';
import { parisMidnightUTC, toParisDayYMD } from '../time/day-split';
import { parisWeekKey } from '../time/week-key';
import { tcgGateway } from '../tcg';
import { isRocketLeagueEnabled } from '../config/features';

export type SignalTierName = 'sentier' | 'falaise' | 'sommet';

export interface MemberAccess {
  inGuild: boolean;
  canViewChannel(channelId: string | null | undefined): boolean;
}

export interface FeatureFlags {
  peakHunters: boolean;
  shop: boolean;
  parties: boolean;
  rocketLeague: boolean;
  challenges: boolean;
  miniGames: boolean;
  payroll: boolean;
}

export interface ActiveChallengeSignal {
  id: string;
  title: string;
  currentTarget: number;
  unit: string;
  streak: number;
  rewardAmount: number;
  needsProofToday: boolean;
}

export interface EnigmeSignal {
  active: boolean;
  actionable: boolean;
  endsAt: number | null;
}

export interface QuizSignal {
  active: boolean;
  actionable: boolean;
  endsAt: number | null;
  themeCount: number;
}

export interface RlTournamentSignal {
  id: string;
  title: string;
  mode: string;
  teamSize: number;
  startsAt: number;
  joined: boolean;
}

export interface RocketLeagueSignal {
  enabled: boolean;
  linked: boolean;
  epicName: string | null;
  imminentTournament: RlTournamentSignal | null;
}

export interface UserActivitySnapshot {
  hasProfile: boolean;
  level: number;
  xp: { current: number; required: number };
  money: number;
  streak: number;
  weeklyPoints: number;
  lastWeekPoints: number;
  totalMsg: number;
  voiceTime: number;
  partyParticipated: number;
  dailyAvailable: boolean;
  totalDailies: number;
  quizAnswered: number;
  arcadePlayed: number;
  hasCardTheme: boolean;
  hasActiveRental: boolean;
  packBudget: { spent: number; cap: number; remaining: number };
}

export interface PeakHuntersRarityCount {
  id: 'legendary' | 'epic' | 'rare' | 'common';
  owned: number;
  total: number;
}

export interface PeakHuntersSnapshot {
  owned: number;
  total: number;
  ownedIds: string[];
  byRarity: PeakHuntersRarityCount[];
  packs: Record<SignalTierName, number>;
  expeditions: Record<SignalTierName, number>;
  fragments: number;
  fragmentsPerExpedition: number;
}

export interface ActivitySignals {
  access: MemberAccess;
  features: FeatureFlags;
  commands: {
    daily: boolean;
    shop: boolean;
    expedition: boolean;
    peakHunters: boolean;
    rl: boolean;
    me: boolean;
  };
  user: UserActivitySnapshot;
  peakHunters: PeakHuntersSnapshot;
  challenges: {
    active: ActiveChallengeSignal[];
    userContributedBefore: boolean;
  };
  enigme: EnigmeSignal;
  quiz: QuizSignal;
  rocketLeague: RocketLeagueSignal;
  partyVisible: boolean;
}

const TIERS: SignalTierName[] = ['sentier', 'falaise', 'sommet'];
const RARITIES: PeakHuntersRarityCount['id'][] = ['legendary', 'epic', 'rare', 'common'];
const ARCADE_GAME_KEYS = ['shifumi', 'puissance4', 'morpion', 'battle', 'bingo', 'justePrix', 'avalanche', 'enigme'] as const;
const RL_IMMINENT_WINDOW_SECONDS = 6 * 3600;

function computeRarityBreakdown(ownedIds: Set<string>): PeakHuntersRarityCount[] {
  const all = MountainService.getAll();
  return RARITIES.map(rarity => {
    const ofRarity = all.filter(m => MountainService.getRarity(m) === rarity);
    return {
      id: rarity,
      owned: ofRarity.filter(m => ownedIds.has(m.id)).length,
      total: ofRarity.length,
    };
  });
}

function perTier(pick: (tier: SignalTierName) => number): Record<SignalTierName, number> {
  return Object.fromEntries(TIERS.map(tier => [tier, pick(tier)])) as Record<SignalTierName, number>;
}

export function isDailyAvailable(lastDailyClaimDate: Date | string | null | undefined, now = new Date()): boolean {
  if (!lastDailyClaimDate) return true;
  const claimDate = lastDailyClaimDate instanceof Date ? lastDailyClaimDate : new Date(lastDailyClaimDate);
  if (Number.isNaN(claimDate.getTime())) return true;
  return claimDate.getTime() < parisMidnightUTC(toParisDayYMD(now)).getTime();
}

function countArcadePlayed(arcade: Record<string, { wins?: number; losses?: number; attempts?: number }> | undefined): number {
  if (!arcade) return 0;
  return ARCADE_GAME_KEYS.reduce((total, key) => {
    const entry = arcade[key];
    if (!entry) return total;
    return total + (entry.wins ?? 0) + (entry.losses ?? 0) + (entry.attempts ?? 0);
  }, 0);
}

interface PermissionCheckable {
  permissionsFor?: (member: GuildMember) => { has: (bit: bigint) => boolean } | null;
}

export async function buildMemberAccess(client: BotClient | undefined, userId: string, channelIds: Iterable<string>): Promise<MemberAccess> {
  const guildId = process.env.GUILD_ID;
  const guild: Guild | undefined = guildId ? client?.guilds?.cache?.get(guildId) : undefined;
  if (!guild) {
    return { inGuild: false, canViewChannel: () => false };
  }

  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) {
    return { inGuild: false, canViewChannel: () => false };
  }

  const uniqueChannels = [...new Set([...channelIds].filter(Boolean))];
  const resolved = new Map<string, boolean>();

  await Promise.all(
    uniqueChannels.map(async channelId => {
      const channel = (guild.channels.cache.get(channelId) ?? (await guild.channels.fetch(channelId).catch(() => null))) as PermissionCheckable | null;
      const allowed = Boolean(channel?.permissionsFor?.(member)?.has(PermissionFlagsBits.ViewChannel));
      resolved.set(channelId, allowed);
    }),
  );

  return {
    inGuild: true,
    canViewChannel(channelId: string | null | undefined): boolean {
      if (!channelId) return true;
      return resolved.get(channelId) ?? false;
    },
  };
}

export function deriveEnigmeSignal(
  state: {
    activeThreadId?: string;
    riddle?: unknown;
    endsAt?: Date | string;
    solvers?: { userId: string }[];
    attempts?: Record<string, number>;
  } | null,
  userId: string,
  enabled: boolean,
  nowMs: number,
): EnigmeSignal {
  const endsAt = state?.endsAt ? new Date(state.endsAt).getTime() : null;
  const active = Boolean(enabled && state?.activeThreadId && state?.riddle && (endsAt === null || endsAt > nowMs));
  const solved = (state?.solvers ?? []).some(solver => solver.userId === userId);
  const exhausted = (state?.attempts?.[userId] ?? 0) >= ENIGME_MAX_ATTEMPTS;
  return {
    active,
    actionable: active && !solved && !exhausted,
    endsAt: active ? endsAt : null,
  };
}

export function deriveQuizSignal(
  config: {
    activeMessageId?: string;
    activeQuestions?: unknown[];
    activeUntil?: Date | string;
    activeAnswers?: Record<string, number>;
  } | null,
  userId: string,
  enabled: boolean,
  nowMs: number,
): QuizSignal {
  const endsAt = config?.activeUntil ? new Date(config.activeUntil).getTime() : null;
  const count = config?.activeQuestions?.length ?? 0;
  const active = Boolean(
    enabled &&
      config?.activeMessageId &&
      config.activeMessageId !== 'pending' &&
      count > 0 &&
      (endsAt === null || endsAt > nowMs),
  );
  const answered = config?.activeAnswers?.[userId] !== undefined;
  return {
    active,
    actionable: active && !answered,
    endsAt: active ? endsAt : null,
    themeCount: active ? count : 0,
  };
}

export async function loadActivitySignals(userId: string, client?: BotClient, now = new Date()): Promise<ActivitySignals> {
  const nowMs = now.getTime();
  const nowS = Math.floor(nowMs / 1000);
  const currentWeek = parisWeekKey(now);
  const today = parisDay(now);

  const rlEnabledByFlag = isRocketLeagueEnabled();
  const [
    account,
    mountains,
    packBudgetSpent,
    activeRentals,
    appConfig,
    peakConfig,
    quizConfig,
    enigmeState,
    payrollConfig,
    rlConfig,
    rlLink,
    challenges,
  ] = await Promise.all([
    UserService.getUserByDiscordId(userId),
    UserMountainsRepository.getByUserId(userId),
    PackBudgetRepository.spent(userId, currentWeek).catch(() => 0),
    ShopRentalRepository.activeOf(userId, now).catch(() => []),
    AppConfigService.getConfig().catch(() => null),
    PeakHuntersConfigRepository.get().catch(() => null),
    QuizConfigModel.findOne().lean().catch(() => null),
    EnigmeRepository.get().catch(() => null),
    PayrollConfigModel.findOne().lean().catch(() => null),
    rlEnabledByFlag ? RlConfigModel.findOne({ key: RL_CONFIG_KEY }).lean().catch(() => null) : Promise.resolve(null),
    rlEnabledByFlag ? RlLinkRepository.findByDiscordId(userId).catch(() => null) : Promise.resolve(null),
    ChallengeRepository.list().catch(() => []),
  ]);

  const publishedChallenges = challenges.filter(c => c.status === 'published');
  const commandChannels = appConfig?.config?.commandChannels ?? {};
  const channels = appConfig?.config?.channels ?? {};
  const partyChannelId = appConfig?.features?.party?.channelId || null;
  const quizChannelId = channels.quiz || peakConfig?.spawnChannelId || null;
  const enigmeChannelId = enigmeState?.activeThreadId || channels.enigme || null;
  const challengesChannelId = channels.challenges || null;
  const rlChannelId = rlConfig?.channelId || null;

  const channelIdsToCheck = [
    partyChannelId,
    quizChannelId,
    enigmeChannelId,
    challengesChannelId,
    peakConfig?.spawnChannelId,
    rlChannelId,
    commandChannels.daily,
    commandChannels.shop,
    commandChannels.rl,
    commandChannels['peak-hunters'],
    commandChannels.expedition,
    commandChannels.me,
    ...publishedChallenges.map(c => c.discord.threadId ?? c.discord.channelId),
  ].filter((id): id is string => Boolean(id));

  const access = await buildMemberAccess(client, userId, channelIdsToCheck);

  const canUseCommand = (name: string) => access.inGuild && access.canViewChannel(commandChannels[name]);
  const arcadeConfig = (appConfig?.features?.arcade ?? {}) as Record<string, { enabled?: boolean } | undefined>;
  const anyArcadeEnabled = ARCADE_GAME_KEYS.some(key => arcadeConfig[key]?.enabled ?? true);
  const enigmeEnabled = (arcadeConfig.enigme?.enabled ?? true) && access.inGuild && access.canViewChannel(enigmeChannelId);
  const quizEnabled = (quizConfig?.enabled !== false) && access.inGuild && access.canViewChannel(quizChannelId);

  const rlFeatureActive = rlEnabledByFlag && Boolean(primeToken()) && Boolean(rlConfig?.enabled || rlConfig?.shopEnabled || rlConfig?.podiumEnabled || rlConfig?.rankRolesEnabled);
  const rlAllowed = rlFeatureActive && access.inGuild && access.canViewChannel(rlChannelId) && canUseCommand('rl');

  const partyEnabled = Boolean(appConfig?.features?.party?.enabled ?? true);
  const partyVisible = partyEnabled && access.inGuild && access.canViewChannel(partyChannelId);

  const peakEnabled =
    !(await tcgGateway.peakHuntersRetired()) && Boolean(peakConfig?.enabled ?? true) && access.inGuild && access.canViewChannel(peakConfig?.spawnChannelId);
  const shopEnabled = access.inGuild && canUseCommand('shop');
  const challengesEnabled = access.inGuild && (Boolean(challengesChannelId) || publishedChallenges.length > 0) && access.canViewChannel(challengesChannelId);
  const miniGamesEnabled = access.inGuild && (quizEnabled || enigmeEnabled || anyArcadeEnabled);
  const payrollEnabled = Boolean(payrollConfig?.enabled);

  const openChallenges = publishedChallenges.filter(c => {
    if (isCompleted(c.state)) return false;
    return access.canViewChannel(c.discord.threadId ?? c.discord.channelId);
  });

  const pendingProofsByChallenge = await Promise.all(
    openChallenges.map(async challenge => {
      const proofs = await ChallengeProofRepository.listByChallenge(challenge.id, ['pending', 'validating']).catch(() => []);
      return [challenge.id, proofs] as const;
    }),
  );
  const pendingMap = new Map(pendingProofsByChallenge);

  const activeChallenges: ActiveChallengeSignal[] = openChallenges.map(challenge => {
    const closure = closureFor(challenge, challenge.state, challenge.contributions, { userId, day: today });
    const pendingProofs = pendingMap.get(challenge.id) ?? [];
    const userHasPendingToday = pendingProofs.some(p => p.authorId === userId && p.day === today);
    return {
      id: challenge.id,
      title: challenge.title,
      currentTarget: challenge.state.currentTarget,
      unit: challenge.unit,
      streak: challenge.state.streak,
      rewardAmount: challenge.rewardAmount,
      needsProofToday: closure === null && !userHasPendingToday,
    };
  });

  const userContributedBefore = challenges.some(c => c.contributions.some(entry => entry.userId === userId));

  const enigme = deriveEnigmeSignal(enigmeState, userId, enigmeEnabled, nowMs);
  const quiz = deriveQuizSignal(quizConfig, userId, quizEnabled, nowMs);

  let imminentTournament: RlTournamentSignal | null = null;
  if (rlAllowed && rlConfig?.enabled) {
    const upcoming = await RlTournamentRepository.findUpcoming(nowS, 5).catch(() => []);
    const allowedModes = rlConfig.modes?.length ? new Set(rlConfig.modes) : null;
    const allowedSizes = rlConfig.teamSizes?.length ? new Set(rlConfig.teamSizes) : null;
    const match = upcoming.find(tournament => {
      if (tournament.startTime > nowS + RL_IMMINENT_WINDOW_SECONDS) return false;
      if (allowedModes && !allowedModes.has(tournament.mode)) return false;
      if (allowedSizes && !allowedSizes.has(tournament.teamSize)) return false;
      return true;
    });
    if (match) {
      imminentTournament = {
        id: match.id,
        title: match.title,
        mode: match.mode,
        teamSize: match.teamSize,
        startsAt: match.startTime * 1000,
        joined: match.participants.includes(userId) || match.secondChanceParticipants.includes(userId),
      };
    }
  }

  const level = account?.profil?.lvl ?? 0;
  const xp = xpProgress(level, account?.profil?.exp ?? 0);
  const dailyAvailable = Boolean(account) && canUseCommand('daily') && isDailyAvailable(account?.stats?.lastDailyClaimDate, now);
  const ownedIds = (mountains?.unlockedMountains ?? []).map(m => m.mountainId);

  return {
    access,
    features: {
      peakHunters: peakEnabled,
      shop: shopEnabled,
      parties: partyVisible,
      rocketLeague: rlAllowed,
      challenges: challengesEnabled,
      miniGames: miniGamesEnabled,
      payroll: payrollEnabled,
    },
    commands: {
      daily: canUseCommand('daily'),
      shop: canUseCommand('shop'),
      expedition: canUseCommand('expedition'),
      peakHunters: canUseCommand('peak-hunters'),
      rl: rlEnabledByFlag && canUseCommand('rl'),
      me: canUseCommand('me'),
    },
    user: {
      hasProfile: Boolean(account),
      level,
      xp: { current: xp.current, required: xp.required },
      money: account?.profil?.money ?? 0,
      streak: account?.stats?.dailyStreak ?? 0,
      weeklyPoints: account?.stats?.activityPoints ?? 0,
      lastWeekPoints: account?.stats?.lastWeekActivityPoints ?? 0,
      totalMsg: account?.stats?.totalMsg ?? 0,
      voiceTime: account?.stats?.voiceTime ?? 0,
      partyParticipated: account?.stats?.partyParticipated ?? 0,
      dailyAvailable,
      totalDailies: account?.stats?.totalDailies ?? 0,
      quizAnswered: account?.stats?.quiz?.totalAnswered ?? 0,
      arcadePlayed: countArcadePlayed(account?.stats?.arcade as unknown as Record<string, { wins?: number; losses?: number; attempts?: number }>),
      hasCardTheme: Boolean(account?.profil?.cardTheme),
      hasActiveRental: activeRentals.length > 0,
      packBudget: {
        spent: packBudgetSpent,
        cap: PACK_WEEKLY_BUDGET,
        remaining: Math.max(0, PACK_WEEKLY_BUDGET - packBudgetSpent),
      },
    },
    peakHunters: {
      owned: ownedIds.length,
      total: MountainService.count,
      ownedIds,
      byRarity: computeRarityBreakdown(new Set(ownedIds)),
      packs: perTier(tier => mountains?.[`${tier}Packs`] ?? 0),
      expeditions: perTier(tier => mountains?.[`${tier}Tickets`] ?? 0),
      fragments: mountains?.fragments ?? 0,
      fragmentsPerExpedition: FRAGMENTS_PER_EXPEDITION,
    },
    challenges: {
      active: activeChallenges,
      userContributedBefore,
    },
    enigme,
    quiz,
    rocketLeague: {
      enabled: rlAllowed,
      linked: Boolean(rlLink),
      epicName: rlLink?.epicName ?? null,
      imminentTournament,
    },
    partyVisible,
  };
}
