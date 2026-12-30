import {
  ButtonInteraction,
  Message,
  MessageFlags,
  TextChannel,
  ThreadChannel,
  type GuildTextBasedChannel,
} from 'discord.js';
import { BotClient } from '../../../../bot/client';
import { getGuildId } from '../../../../shared/guild';
import { AppConfigService } from '../../../discord/services/app-config.service';
import { GamesForumService } from '../../../discord/services/games-forum.service';
import { resolveGameChannel } from '../../../../shared/games/game-channel';
import { ArcadeStatsService } from '../../services/arcade-stats.service';
import { UserService } from '../../../user/services/user.service';
import { LevelingService } from '../../../leveling/services/leveling.service';
import { awardExpeditions, addFragmentsAndAward } from '../../../peak-hunters/services/expedition.service';
import { ArcadeScheduleService } from '../../schedule/services/arcade-schedule.service';
import { LogService } from '../../../../shared/logs/logs.service';
import { toParisDayYMD, todayAtParis } from '../../../../shared/time/day-split';
import { GameResultRepository } from '../../results/repositories/game-result.repository';
import { BingoRepository } from '../repositories/bingo.repository';
import type { IBingoStateDoc } from '../models/bingo-state.model';
import {
  BINGO_BOARD_MIN_EDIT_INTERVAL_MS,
  BINGO_BONUS_COUNT,
  BINGO_BONUS_EXPEDITIONS,
  BINGO_NOTICE_MS,
  BINGO_NUMBER_MAX,
  BINGO_NUMBER_MIN,
  BINGO_RANDOM_PICK_ATTEMPTS,
  BINGO_REWARD,
  BINGO_SPAWN_HOUR,
  BINGO_THREAD_AUTO_ARCHIVE_MINUTES,
} from '../constants/bingo.constants';
import { rc } from '../../../../shared/economy/currency';
import { signalHubActivityChanged } from '../../../../shared/games/games-hub-signal';
import { discordPanelMessages } from '../../../../shared/discord/panel-messages';
import { LivePanel } from '../../../../shared/discord/live-panel';
import { sendTransientNotice } from '../../../../shared/discord/transient-notice';
import { GAME_OUTCOME_TTL_MS, gameOutcome } from '../../../../shared/discord/ephemeral-outcome';
import { buildBingoBoard, type BingoBoardView } from './bingo-board';
import { GameMessageCleaner } from '../../../../shared/discord/game-message-cleaner';
import { launchBingo } from './bingo-launch';
import { bingoGameKey, payBingoWin, type BingoWinPayouts } from './bingo-settlement';
import { mintOnce } from '../../../../shared/economy/wallet';
import {
  cooldownOf,
  cooldownSecondsOf,
  isPlayable,
  parseEntry,
  pickRemainingNumber,
  rejectionOf,
  rejectionText,
  type BingoRejection,
} from './bingo-rules';

const LOG_FEATURE = '🎯 Bingo';
const WIN_SETTLE_LEASE_MS = 2 * 60_000;
const WIN_RETRY_MS = 60_000;
const winRewards = () => `+**${BINGO_REWARD.money}** ${rc()} · +**${BINGO_REWARD.xp}** XP · +**${BINGO_REWARD.expeditions}** packs`;

const BINGO_WIN_PAYOUTS: BingoWinPayouts = {
  async mint(userId, amount, reason, receipt) {
    await UserService.ensureAccount(userId);
    await mintOnce(userId, amount, reason, receipt);
  },
  async recordWin(userId, receipt) {
    const xp = await LevelingService.xpReward(BINGO_REWARD.xp);
    await UserService.recordArcadeWinOnce(userId, 'bingo', xp, receipt);
    if (xp > 0) await LevelingService.catchUpLevel(userId);
  },
  async expeditions(userId, count, receipt) {
    return (await awardExpeditions(userId, count, { gameWin: true, reason: 'Bingo — victoire', receipt })).summary;
  },
  async participation(userId, fragments, receipt) {
    await UserService.ensureAccount(userId);
    await addFragmentsAndAward(userId, fragments, receipt);
  },
  result: (winnerId, details, receipt) => GameResultRepository.recordOnce('bingo', winnerId, receipt, 1, details),
  countGame: receipt => ArcadeStatsService.incrementTotalGamesOnce('bingo', receipt),
};

export type BingoPlayOutcome =
  | { kind: 'inactive' }
  | { kind: 'rejected'; rejection: BingoRejection; num: number; cooldownUntil: Date | null }
  | { kind: 'miss'; num: number; cooldownUntil: Date | null }
  | { kind: 'bonus'; num: number; cooldownUntil: Date | null; summary: string }
  | { kind: 'won'; num: number; summary: string };

const unix = (date: Date) => Math.floor(date.getTime() / 1000);
const nextTurnText = (until: Date | null) =>
  until ? `Prochain coup <t:${unix(until)}:R>.` : 'Prochain coup dès qu’un autre joueur a tenté sa chance.';
const isActive = (state: IBingoStateDoc | null, now = new Date()): state is IBingoStateDoc => isPlayable(state, now);

function cooldownsOf(state: IBingoStateDoc): Map<string, Date> {
  return new Map([...(state.activeCooldownUntil?.entries() ?? [])].map(([userId, until]) => [userId, new Date(until)]));
}

const gameKey = (state: IBingoStateDoc) => `${state.activeThreadId}:${state.activeStartedAt?.getTime() ?? ''}`;

function boardChannelOf(state: IBingoStateDoc): string {
  return state.activeBoardChannelId ?? state.activeThreadId!;
}

function openView(state: IBingoStateDoc, cooldownSeconds: number, now: Date): BingoBoardView {
  return {
    phase: 'open',
    guesses: state.activeGuesses ?? [],
    guessers: state.activeGuessers ?? [],
    bonusFound: state.activeBonusFound ?? [],
    bonusLeft: state.activeBonusNumbers?.length ?? 0,
    lastGuesserId: state.activeLastGuesserId ?? null,
    cooldowns: cooldownsOf(state),
    cooldownSeconds,
    now,
  };
}

export class BingoService {
  private static board: LivePanel | null = null;
  private static boardKey: string | null = null;
  private static winRetry: ReturnType<typeof setTimeout> | null = null;
  private static readonly lastNoticeAt = new Map<string, number>();
  private static readonly cleaner = new GameMessageCleaner(
    (channelId) =>
      void LogService.warning(
        `Il me manque *Gérer les messages* dans <#${channelId}> : les numéros joués restent dans le salon le temps de la partie. Le tableau, lui, est à jour.`,
        { feature: LOG_FEATURE, title: '⚠️ Permission manquante' },
      ).catch(() => {}),
    (error) =>
      void LogService.warning(`Numéro joué non supprimé : ${error instanceof Error ? error.message : String(error)}`, {
        feature: LOG_FEATURE,
        title: '⚠️ Suppression',
      }).catch(() => {}),
  );

  static async cooldownSeconds(): Promise<number> {
    const appConfig = await AppConfigService.getOrCreateConfig();
    return cooldownSecondsOf(appConfig.features.arcade?.bingo?.cooldownSeconds);
  }

  private static boardFor(client: BotClient, state: IBingoStateDoc): LivePanel {
    const key = gameKey(state);
    if (this.board && this.boardKey === key) return this.board;
    this.boardKey = key;
    this.board = new LivePanel({
      messages: discordPanelMessages(client),
      channelId: boardChannelOf(state),
      messageId: state.activeMessageId ?? null,
      minIntervalMs: BINGO_BOARD_MIN_EDIT_INTERVAL_MS,
      onRecreated: (id) => BingoRepository.setMessageId(id),
      onError: (err) =>
        void LogService.warning(`Tableau du bingo non mis à jour : ${err instanceof Error ? err.message : String(err)}`, {
          feature: LOG_FEATURE,
          title: '⚠️ Tableau',
        }).catch(() => {}),
    });
    return this.board;
  }

  private static refreshBoard(client: BotClient, state: IBingoStateDoc): Promise<void> {
    const key = gameKey(state);
    return this.boardFor(client, state).refresh(async () => {
      const fresh = await BingoRepository.get();
      if (!isActive(fresh) || gameKey(fresh) !== key) return null;
      return buildBingoBoard(openView(fresh, await this.cooldownSeconds(), new Date()));
    });
  }

  /** Le compte à rebours `<t:…:R>` avance seul ; seul le passage à « ✅ prêt » demande une édition. */
  private static refreshWhenReady(client: BotClient, state: IBingoStateDoc, until: Date | null): void {
    if (!until) return;
    const delay = until.getTime() - Date.now() + 1000;
    if (delay <= 0) return;
    const key = gameKey(state);
    setTimeout(async () => {
      const fresh = await BingoRepository.get().catch(() => null);
      if (isActive(fresh) && gameKey(fresh) === key) await this.refreshBoard(client, fresh).catch(() => {});
    }, delay).unref();
  }

  private static newGame(): void {
    this.board = null;
    this.boardKey = null;
    this.lastNoticeAt.clear();
    this.cleaner.newGame();
  }

  static async planDay(client: BotClient): Promise<void> {
    const state = await BingoRepository.getOrCreate();

    if (state.activeThreadId) await this.expire(client, state);
    if (state.nextSpawnAt && state.nextSpawnAt.getTime() > Date.now()) return;

    if (!(await ArcadeScheduleService.isToday(client, 'bingo'))) {
      LogService.info("Pas de bingo aujourd'hui (planning).", {
        feature: LOG_FEATURE,
        title: '🗓️ Planification du jour',
      }).catch(() => {});
      return;
    }

    const nextSpawnAt = todayAtParis(BINGO_SPAWN_HOUR);
    await BingoRepository.setNextSpawn(nextSpawnAt);
    this.scheduleTimer(client, nextSpawnAt);

    const unixAt = unix(nextSpawnAt);
    LogService.info(`Bingo programmé <t:${unixAt}:T> (<t:${unixAt}:R>)`, {
      feature: LOG_FEATURE,
      title: '🗓️ Planification du jour',
    }).catch(() => {});
  }

  static async rehydrate(client: BotClient): Promise<void> {
    const state = await BingoRepository.get();
    if (state?.activeWinnerId) {
      await this.resumePendingWin(client, state);
      return;
    }
    if (state?.activeThreadId && state.activeStartedAt && toParisDayYMD(state.activeStartedAt) !== toParisDayYMD(new Date())) {
      await this.expire(client, state);
      return;
    }
    if (state?.activeThreadId && state.activeTarget) {
      await this.refreshBoard(client, state);
      for (const until of cooldownsOf(state).values()) this.refreshWhenReady(client, state, until);
      return;
    }
    if (!state?.nextSpawnAt) return;

    const ts = state.nextSpawnAt.getTime();
    if (ts <= Date.now()) {
      if (!state.activeThreadId) {
        await this.spawn(client);
      }
      return;
    }

    this.scheduleTimer(client, state.nextSpawnAt);
    const unixAt = unix(state.nextSpawnAt);
    LogService.info(`Bingo réhydraté <t:${unixAt}:T> (<t:${unixAt}:R>)`, {
      feature: LOG_FEATURE,
      title: '🔄 Réhydratation',
    }).catch(() => {});
  }

  private static scheduleTimer(client: BotClient, date: Date): void {
    const delay = date.getTime() - Date.now();
    if (delay <= 0) {
      this.spawn(client).catch(() => {});
      return;
    }
    setTimeout(() => {
      this.spawn(client).catch((err) => console.error('[Bingo] spawn error:', err));
    }, delay);
  }

  private static async restoreSlowmode(channel: GuildTextBasedChannel, state: IBingoStateDoc): Promise<void> {
    const original = state.activeOriginalSlowmode ?? 0;
    const current = 'rateLimitPerUser' in channel ? channel.rateLimitPerUser ?? 0 : 0;
    if (current !== original) await channel.setRateLimitPerUser(original).catch(() => {});
  }

  static async spawn(client: BotClient): Promise<void> {
    const appConfig = await AppConfigService.getOrCreateConfig();
    const isEnabled = appConfig.features.arcade?.bingo?.enabled ?? true;
    const channelId = appConfig.config.channels?.arcade;

    if (!isEnabled) {
      LogService.info('Bingo désactivé dans la configuration, spawn ignoré.', {
        feature: LOG_FEATURE,
        title: '⏸️ Spawn ignoré',
      }).catch(() => {});
      await BingoRepository.setNextSpawn(null);
      return;
    }

    const destination = await resolveGameChannel(client, 'bingo');
    if (!channelId && !destination) {
      LogService.warning('Aucun salon arcade ni post forum configuré, bingo annulé.', {
        feature: LOG_FEATURE,
        title: '⚠️ Spawn annulé',
      }).catch(() => {});
      await BingoRepository.setNextSpawn(null);
      return;
    }

    const guild = await client.guilds.fetch(getGuildId()).catch(() => null);
    if (!guild) {
      LogService.warning('Guild introuvable, bingo annulé.', {
        feature: LOG_FEATURE,
        title: '⚠️ Spawn annulé',
      }).catch(() => {});
      return;
    }

    const target = Math.floor(Math.random() * BINGO_NUMBER_MAX) + BINGO_NUMBER_MIN;
    const bonusNumbers = this.pickBonusNumbers(target);
    const board = buildBingoBoard({
      phase: 'open',
      guesses: [],
      guessers: [],
      bonusFound: [],
      bonusLeft: bonusNumbers.length,
      lastGuesserId: null,
      cooldowns: new Map(),
      cooldownSeconds: cooldownSecondsOf(appConfig.features.arcade?.bingo?.cooldownSeconds),
      now: new Date(),
    });
    const boardMessage = { components: board, flags: MessageFlags.IsComponentsV2 as const, allowedMentions: { parse: [] } };

    if (destination) {
      const post = destination.channel;
      await GamesForumService.setThreadLocked(client, post.id, false);
      try {
        await launchBingo({
          currentSlowmode: () => ('rateLimitPerUser' in post ? post.rateLimitPerUser ?? 0 : 0),
          postBoard: () => post.send(boardMessage),
          announce: async () => {
            await GamesForumService.pingGameRole(post, 'bingo', `Un bingo démarre — devinez le nombre entre ${BINGO_NUMBER_MIN} et ${BINGO_NUMBER_MAX} !`);
            return GamesForumService.announce(client, `🎯 **Un bingo vient de démarrer !** Trouvez le nombre mystère → <#${post.id}>`);
          },
          activate: ({ messageId, announceMessageId, originalSlowmode }) =>
            BingoRepository.setActive({
              channelId: (post.isThread() ? post.parentId : null) ?? post.id,
              messageId,
              threadId: post.id,
              boardChannelId: post.id,
              originalSlowmode,
              target,
              bonusNumbers,
              startedAt: new Date(),
              announceMessageId,
            }),
          setSlowmode: async (seconds) => void (await post.setRateLimitPerUser(seconds)),
          withdraw: async ({ messageId, announceMessageId }) => {
            await post.messages.delete(messageId).catch(() => {});
            await GamesForumService.deleteAnnounce(client, announceMessageId);
          },
        });
      } catch (err) {
        LogService.error(`Lancement du bingo dans <#${post.id}> en échec, rien n'a été modifié : ${err instanceof Error ? err.message : String(err)}`, {
          feature: LOG_FEATURE,
          title: '⚠️ Spawn annulé',
        }).catch(() => {});
        return;
      }
      this.newGame();
      signalHubActivityChanged();

      LogService.info(`Bingo lancé dans <#${post.id}>`, {
        feature: LOG_FEATURE,
        title: '🎯 Spawn',
      }).catch(() => {});
      return;
    }

    const channel = channelId ? await guild.channels.fetch(channelId).catch(() => null) : null;
    if (!channel || !channel.isTextBased() || channel.isThread()) {
      LogService.warning(`Salon arcade invalide ou introuvable (${channelId}), bingo annulé.`, {
        feature: LOG_FEATURE,
        title: '⚠️ Spawn annulé',
      }).catch(() => {});
      return;
    }

    const message = await (channel as TextChannel).send(boardMessage);

    let thread: ThreadChannel;
    try {
      thread = await message.startThread({
        name: '🎯 Bingo — trouvez le nombre !',
        autoArchiveDuration: BINGO_THREAD_AUTO_ARCHIVE_MINUTES,
      });
    } catch (err) {
      console.error('[Bingo] startThread error:', err);
      await message.delete().catch(() => {});
      return;
    }

    await BingoRepository.setActive({
      channelId: channel.id,
      messageId: message.id,
      threadId: thread.id,
      boardChannelId: channel.id,
      originalSlowmode: 0,
      target,
      bonusNumbers,
      startedAt: new Date(),
    });
    this.newGame();
    signalHubActivityChanged();

    LogService.info(`Bingo lancé dans <#${channel.id}>`, {
      feature: LOG_FEATURE,
      title: '🎯 Spawn',
    }).catch(() => {});
  }

  private static pickBonusNumbers(target: number): number[] {
    const pool: number[] = [];
    for (let n = BINGO_NUMBER_MIN; n <= BINGO_NUMBER_MAX; n++) {
      if (n !== target) pool.push(n);
    }
    const picked: number[] = [];
    for (let i = 0; i < BINGO_BONUS_COUNT && pool.length > 0; i++) {
      const idx = Math.floor(Math.random() * pool.length);
      picked.push(pool.splice(idx, 1)[0]);
    }
    return picked;
  }

  static async play(client: BotClient, userId: string, num: number): Promise<BingoPlayOutcome> {
    const state = await BingoRepository.get();
    if (!isActive(state)) return { kind: 'inactive' };
    return this.playOn(client, state, userId, num);
  }

  /** Deux clics simultanés peuvent tirer le même numéro : le perdant retire parmi ceux qui restent. */
  static async playRandom(client: BotClient, userId: string): Promise<BingoPlayOutcome> {
    for (let attempt = 1; ; attempt++) {
      const state = await BingoRepository.get();
      if (!isActive(state)) return { kind: 'inactive' };
      const num = pickRemainingNumber(state.activeGuesses ?? []);
      if (num === null) return { kind: 'inactive' };
      const outcome = await this.playOn(client, state, userId, num);
      const lostRace = outcome.kind === 'rejected' && outcome.rejection === 'already-played';
      if (!lostRace || attempt >= BINGO_RANDOM_PICK_ATTEMPTS) return outcome;
    }
  }

  private static async playOn(client: BotClient, state: IBingoStateDoc, userId: string, num: number): Promise<BingoPlayOutcome> {
    const now = new Date();
    const rejection = rejectionOf(state, userId, num, now);
    if (rejection) return { kind: 'rejected', rejection, num, cooldownUntil: cooldownOf(state, userId, now) };

    const cooldownSeconds = await this.cooldownSeconds();
    const cooldownUntil = new Date(now.getTime() + cooldownSeconds * 1000);
    const registered = await BingoRepository.registerGuess(userId, num, now, cooldownUntil, num === state.activeTarget);
    if (!registered) {
      const fresh = await BingoRepository.get();
      if (!isActive(fresh)) return { kind: 'inactive' };
      const late = new Date();
      return { kind: 'rejected', rejection: rejectionOf(fresh, userId, num, late) ?? 'already-played', num, cooldownUntil: cooldownOf(fresh, userId, late) };
    }
    if (registered.firstOfGame) await UserService.recordArcadeAttempt(userId, 'bingo');
    const updated = registered.state;

    if (num === state.activeTarget) {
      return { kind: 'won', num, summary: await this.handleWin(client, updated, userId) };
    }

    const nextTurn = cooldownSeconds > 0 ? cooldownUntil : null;
    let bonusSummary: string | null = null;
    if (state.activeBonusNumbers?.includes(num) && (await BingoRepository.claimBonus(num))) {
      const expeditions = await awardExpeditions(userId, BINGO_BONUS_EXPEDITIONS, { reason: 'Bingo — numéro bonus' });
      bonusSummary = expeditions.summary;
      LogService.info(`<@${userId}> a trouvé un numéro bonus (**${num}**) — ${expeditions.summary}`, {
        feature: LOG_FEATURE,
        title: '🎁 Bonus',
      }).catch(() => {});
    }

    void this.refreshBoard(client, updated).catch(() => {});
    this.refreshWhenReady(client, updated, nextTurn);
    return bonusSummary === null
      ? { kind: 'miss', num, cooldownUntil: nextTurn }
      : { kind: 'bonus', num, cooldownUntil: nextTurn, summary: bonusSummary };
  }

  static async handleMessage(message: Message, client: BotClient): Promise<void> {
    if (message.author.bot || !message.inGuild()) return;
    const num = parseEntry(message.content);
    if (num === null) return;

    const state = await BingoRepository.get();
    if (!isActive(state) || message.channel.id !== state.activeThreadId) return;

    const deleted = await this.cleaner.remove(message);
    const outcome = await this.play(client, message.author.id, num);
    await this.answerInChannel(message, outcome, deleted);
  }

  private static async answerInChannel(message: Message<true>, outcome: BingoPlayOutcome, deleted: boolean): Promise<void> {
    const userId = message.author.id;
    const notice = (content: string) =>
      sendTransientNotice(message.channel, `<@${userId}> ${content}`, { ttlMs: BINGO_NOTICE_MS, mentionUserId: userId });

    switch (outcome.kind) {
      case 'rejected':
        if (this.mayNotify(userId)) await notice(rejectionText(outcome.rejection, outcome.num, outcome.cooldownUntil));
        return;
      case 'miss':
        if (!deleted) await message.react('❌').catch(() => {});
        return;
      case 'bonus':
        if (!deleted) await message.react('🎁').catch(() => {});
        await notice(`🎁 **Numéro bonus !** Le **${outcome.num}** rapporte ${BINGO_BONUS_EXPEDITIONS} pack ${outcome.summary}, le bingo continue !`);
        return;
      case 'won':
        if (!deleted) await message.react('🎉').catch(() => {});
        await notice(`🎉 **BINGO !** Le **${outcome.num}** était le nombre mystère : ${outcome.summary}`);
        return;
      case 'inactive':
        return;
    }
  }

  private static mayNotify(userId: string, now = Date.now()): boolean {
    const last = this.lastNoticeAt.get(userId);
    if (last !== undefined && now - last < BINGO_NOTICE_MS) return false;
    this.lastNoticeAt.set(userId, now);
    return true;
  }

  static async handleButton(interaction: ButtonInteraction): Promise<void> {
    const answer = await gameOutcome(interaction, GAME_OUTCOME_TTL_MS).defer();
    try {
      const outcome = await this.playRandom(interaction.client as BotClient, interaction.user.id);
      await answer.finish({ text: this.randomPlayAnswer(outcome) });
    } catch (err) {
      LogService.error(`Coup aléatoire du bingo en échec : ${err instanceof Error ? err.message : String(err)}`, {
        feature: LOG_FEATURE,
        title: '⚠️ Aléatoire',
      }).catch(() => {});
      await answer.finish({ text: '⚠️ Une erreur m’a empêché de traiter ton coup : vérifie le tableau avant de rejouer.' }).catch(() => {});
    }
  }

  private static randomPlayAnswer(outcome: BingoPlayOutcome): string {
    switch (outcome.kind) {
      case 'inactive':
        return 'Le bingo est terminé.';
      case 'rejected':
        return outcome.rejection === 'already-played'
          ? '🎲 Trop de monde en même temps : tous mes tirages ont été pris, reclique !'
          : rejectionText(outcome.rejection, outcome.num, outcome.cooldownUntil);
      case 'miss':
        return `🎲 Tu as joué le **${outcome.num}** : ce n’est pas le nombre mystère. ${nextTurnText(outcome.cooldownUntil)}`;
      case 'bonus':
        return `🎲 Tu as joué le **${outcome.num}** : 🎁 **numéro bonus !** Il te rapporte ${BINGO_BONUS_EXPEDITIONS} pack ${outcome.summary}, le bingo continue. ${nextTurnText(outcome.cooldownUntil)}`;
      case 'won':
        return `🎲 Tu as joué le **${outcome.num}** : 🎉 **BINGO !** C’était le nombre mystère : ${outcome.summary}`;
    }
  }

  /** Minuit : le nettoyage du salon des jeux est passé avant, le tableau n'est édité que s'il existe encore. */
  static async expire(client: BotClient, state: IBingoStateDoc): Promise<void> {
    if (!state.activeThreadId) return;
    if (state.activeWinnerId) {
      await this.resumePendingWin(client, state);
      return;
    }

    await this.board?.finish(async () => null);
    if (state.activeMessageId && state.activeTarget) {
      const view: BingoBoardView = {
        phase: 'expired',
        target: state.activeTarget,
        guesses: state.activeGuesses ?? [],
        guessers: state.activeGuessers ?? [],
        bonusFound: state.activeBonusFound ?? [],
      };
      await discordPanelMessages(client).edit(boardChannelOf(state), state.activeMessageId, buildBingoBoard(view)).catch(() => false);
    }
    await this.closeGameChannel(client, state);

    await GamesForumService.deleteAnnounce(client, state.announceMessageId);
    await BingoRepository.clearActive();
    signalHubActivityChanged();
    LogService.info(`Bingo expiré à minuit sans gagnant (cible **${state.activeTarget}**, ${(state.activeGuesses ?? []).length} essai(s)).`, {
      feature: LOG_FEATURE,
      title: '⏰ Expiré',
    }).catch(() => {});
  }

  private static async handleWin(client: BotClient, state: IBingoStateDoc, winnerId: string): Promise<string> {
    try {
      const summary = await this.settleWin(client, state, winnerId);
      if (summary === null) this.retryWinLater(client, this.leaseDelay(state));
      return summary ?? winRewards();
    } catch (error) {
      this.retryWinLater(client);
      throw error;
    }
  }

  /** Victoire posée mais pas versée (arrêt, erreur) : reprise au démarrage, à minuit et une minute après un échec. */
  private static async resumePendingWin(client: BotClient, state: IBingoStateDoc | null): Promise<void> {
    if (!state?.activeWinnerId || !state.activeStartedAt) return;
    const summary = await this.settleWin(client, state, state.activeWinnerId).catch(error => {
      console.error('[Bingo] reprise de la victoire impossible :', error);
      this.retryWinLater(client);
      return undefined;
    });
    if (summary === null) this.retryWinLater(client, this.leaseDelay(state));
  }

  /** Bail tenu par un autre versement (ou par un processus arrêté) : on réessaie à son échéance. */
  private static leaseDelay(state: IBingoStateDoc): number {
    const until = state.activeSettleUntil?.getTime() ?? Date.now() + WIN_SETTLE_LEASE_MS;
    return Math.max(1_000, until - Date.now() + 1_000);
  }

  private static winPayouts(): BingoWinPayouts {
    return BINGO_WIN_PAYOUTS;
  }

  private static retryWinLater(client: BotClient, delayMs = WIN_RETRY_MS): void {
    if (this.winRetry) return;
    this.winRetry = setTimeout(() => {
      this.winRetry = null;
      BingoRepository.get()
        .then(state => this.resumePendingWin(client, state))
        .catch(error => console.error('[Bingo] reprise de la victoire impossible :', error));
    }, delayMs);
    this.winRetry.unref?.();
  }

  /** `null` si un autre versement tient le bail. Un échec rend le bail pour que la reprise suivante ne l'attende pas. */
  private static async settleWin(client: BotClient, state: IBingoStateDoc, winnerId: string): Promise<string | null> {
    const startedAt = state.activeStartedAt!;
    const now = Date.now();
    const leaseUntil = new Date(now + WIN_SETTLE_LEASE_MS);
    if (!(await BingoRepository.claimSettlement(startedAt, new Date(now), leaseUntil))) return null;
    try {
      return await this.completeWin(client, state, winnerId);
    } catch (error) {
      await BingoRepository.releaseSettlement(startedAt, leaseUntil).catch(() => undefined);
      throw error;
    }
  }

  private static async completeWin(client: BotClient, state: IBingoStateDoc, winnerId: string): Promise<string> {
    const startedAt = state.activeStartedAt!;

    const target = state.activeTarget!;
    const guessCount = state.activeGuesses?.length ?? 0;
    const expeditions = await payBingoWin(this.winPayouts(), {
      key: bingoGameKey(startedAt),
      winnerId,
      guessers: state.activeGuessers ?? [],
      guessCount,
    });

    await this.boardFor(client, state).finish(async () =>
      buildBingoBoard({
        phase: 'won',
        target,
        winnerId,
        guesses: state.activeGuesses ?? [],
        guessers: state.activeGuessers ?? [],
        bonusFound: state.activeBonusFound ?? [],
      }),
    );
    await this.closeGameChannel(client, state);

    await GamesForumService.deleteAnnounce(client, state.announceMessageId);
    await BingoRepository.clearActive(startedAt);
    signalHubActivityChanged();

    LogService.success(
      `<@${winnerId}> a gagné le bingo (cible **${target}**, **${guessCount}** coup${guessCount > 1 ? 's' : ''}) — +${BINGO_REWARD.money} 💰 · +${BINGO_REWARD.xp} XP · ${expeditions}`,
      { feature: LOG_FEATURE, title: '🏆 Gagnant' },
    ).catch(() => {});

    return `${winRewards()} ${expeditions}`;
  }

  private static async closeGameChannel(client: BotClient, state: IBingoStateDoc): Promise<void> {
    const channel = await client.channels.fetch(state.activeThreadId!).catch(() => null);
    if (!channel?.isTextBased() || channel.isDMBased()) return;
    await this.restoreSlowmode(channel, state);
    if (!channel.isThread()) return;
    await channel.setLocked(true).catch(() => {});
    const forumConfig = await GamesForumService.getConfig();
    if (channel.id !== forumConfig.bingoThreadId) await channel.setArchived(true).catch(() => {});
  }
}
