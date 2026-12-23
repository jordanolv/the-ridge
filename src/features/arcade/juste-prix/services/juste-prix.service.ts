import { Message, MessageFlags } from 'discord.js';
import { BotClient } from '../../../../bot/client';
import { ArcadeScheduleService } from '../../schedule/services/arcade-schedule.service';
import { todayAtParis } from '../../../../shared/time/day-split';
import { LogService } from '../../../../shared/logs/logs.service';
import { GamesForumService } from '../../../discord/services/games-forum.service';
import { resolveGameChannel } from '../../../../shared/games/game-channel';
import { AppConfigService } from '../../../discord/services/app-config.service';
import { UserService } from '../../../user/services/user.service';
import { LevelingService } from '../../../leveling/services/leveling.service';
import { awardExpeditions, addFragmentsAndAward } from '../../../peak-hunters/services/expedition.service';
import { ArcadeStatsService } from '../../services/arcade-stats.service';
import { GameResultRepository } from '../../results/repositories/game-result.repository';
import { JustePrixRepository } from '../repositories/juste-prix.repository';
import type { IJustePrixStateDoc } from '../models/juste-prix-state.model';
import {
  JP_EXACT_BONUS_EXPEDITIONS,
  JP_SPAWN_HOUR,
  JP_NUMBER_MAX,
  JP_NUMBER_MIN,
  JP_REVEAL_HOUR,
  JP_PARTICIPATION_FRAGMENTS,
  JP_REWARD_CLOSEST,
} from '../constants/juste-prix.constants';
import { discordPanelMessages } from '../../../../shared/discord/panel-messages';
import { LivePanel } from '../../../../shared/discord/live-panel';
import { buildJustePrixPanel, participantsInOrder, rankGuesses, type JustePrixPanelView } from './juste-prix-panel';
import { signalHubActivityChanged } from '../../../../shared/games/games-hub-signal';

const LOG_FEATURE = '💰 Juste Prix';
const PANEL_MIN_EDIT_INTERVAL_MS = 1500;
const TRANSIENT_NOTICE_MS = 6000;

export class JustePrixService {
  private static livePanel: LivePanel | null = null;

  private static async isEnabled(): Promise<boolean> {
    const appConfig = await AppConfigService.getOrCreateConfig();
    return (appConfig.features.arcade as any)?.justePrix?.enabled ?? true;
  }

  private static panelFor(client: BotClient, channelId: string, messageId: string | null): LivePanel {
    if (this.livePanel?.channelId === channelId) return this.livePanel;
    this.livePanel = new LivePanel({
      messages: discordPanelMessages(client),
      channelId,
      messageId,
      minIntervalMs: PANEL_MIN_EDIT_INTERVAL_MS,
      onRecreated: (id) => JustePrixRepository.setMessageId(id),
      onError: (err) => {
        LogService.warning(`Panneau du Juste Prix non mis à jour : ${err instanceof Error ? err.message : String(err)}`, {
          feature: LOG_FEATURE,
          title: '⚠️ Panneau',
        }).catch(() => {});
      },
    });
    return this.livePanel;
  }

  private static refreshParticipants(client: BotClient, state: IJustePrixStateDoc): Promise<void> {
    return this.panelFor(client, state.activeThreadId!, state.activeMessageId ?? null).refresh(async () => {
      const fresh = await JustePrixRepository.get();
      if (fresh?.activeThreadId !== state.activeThreadId || !fresh?.activeEndsAt) return null;
      return buildJustePrixPanel({ phase: 'open', endsAt: fresh.activeEndsAt, participants: participantsInOrder(fresh.guesses ?? {}) });
    });
  }

  private static async showFinalPanel(client: BotClient, state: IJustePrixStateDoc, view: JustePrixPanelView): Promise<void> {
    await this.panelFor(client, state.activeThreadId!, state.activeMessageId ?? null).finish(async () => buildJustePrixPanel(view));
  }

  private static async sendTransientNotice(message: Message<true>, content: string): Promise<void> {
    const notice = await message.channel.send({ content, allowedMentions: { users: [message.author.id] } }).catch(() => null);
    if (notice) setTimeout(() => notice.delete().catch(() => {}), TRANSIENT_NOTICE_MS);
  }

  static async planDay(client: BotClient): Promise<void> {
    const state = await JustePrixRepository.getOrCreate();

    if (state.activeThreadId) {
      // Manche de la veille jamais résolue (bot down à 21h) : on résout maintenant
      await this.resolve(client);
    }
    if (state.nextSpawnAt && state.nextSpawnAt.getTime() > Date.now()) return;

    if (!(await ArcadeScheduleService.isToday(client, 'justePrix'))) {
      LogService.info("Pas de Juste Prix aujourd'hui (planning).", {
        feature: LOG_FEATURE,
        title: '🗓️ Planification du jour',
      }).catch(() => {});
      return;
    }

    const nextSpawnAt = todayAtParis(JP_SPAWN_HOUR);
    await JustePrixRepository.setNextSpawn(nextSpawnAt);
    this.scheduleTimer(client, nextSpawnAt, () => this.spawn(client));

    const unix = Math.floor(nextSpawnAt.getTime() / 1000);
    LogService.info(`Juste Prix programmé <t:${unix}:T> (<t:${unix}:R>)`, {
      feature: LOG_FEATURE,
      title: '🗓️ Planification du jour',
    }).catch(() => {});
  }

  static async rehydrate(client: BotClient): Promise<void> {
    const state = await JustePrixRepository.get();
    if (!state) return;

    if (state.activeThreadId && state.activeEndsAt) {
      const remaining = state.activeEndsAt.getTime() - Date.now();
      if (remaining <= 0) await this.resolve(client);
      else this.scheduleTimer(client, state.activeEndsAt, () => this.resolve(client));
      return;
    }

    if (state.nextSpawnAt) {
      if (state.nextSpawnAt.getTime() <= Date.now()) await this.spawn(client);
      else this.scheduleTimer(client, state.nextSpawnAt, () => this.spawn(client));
    }
  }

  private static scheduleTimer(client: BotClient, date: Date, action: () => Promise<void>): void {
    const delay = Math.max(date.getTime() - Date.now(), 0);
    setTimeout(() => {
      action().catch((err) => console.error('[JustePrix] timer error:', err));
    }, delay);
  }

  static async spawn(client: BotClient): Promise<void> {
    if (!(await this.isEnabled())) {
      await JustePrixRepository.setNextSpawn(null);
      return;
    }

    const state = await JustePrixRepository.getOrCreate();
    if (state.activeThreadId) return;

    const destination = await resolveGameChannel(client, 'justePrix');
    if (!destination) {
      LogService.warning('Ni salon des jeux ni post forum 💰 Juste Prix utilisable, manche annulée (configure le salon ou le forum des jeux).', {
        feature: LOG_FEATURE,
        title: '⚠️ Spawn annulé',
      }).catch(() => {});
      await JustePrixRepository.setNextSpawn(null);
      return;
    }
    const post = destination.channel;

    const endsAt = todayAtParis(JP_REVEAL_HOUR);
    if (endsAt.getTime() <= Date.now()) {
      await JustePrixRepository.setNextSpawn(null);
      return;
    }

    const target = JP_NUMBER_MIN + Math.floor(Math.random() * (JP_NUMBER_MAX - JP_NUMBER_MIN + 1));
    await GamesForumService.setThreadLocked(client, post.id, false);
    const message = await post.send({
      components: [buildJustePrixPanel({ phase: 'open', endsAt, participants: [] })],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
    await GamesForumService.pingGameRole(post, 'justePrix', `Une manche du Juste Prix démarre — un nombre entre ${JP_NUMBER_MIN} et ${JP_NUMBER_MAX}, révélation à ${JP_REVEAL_HOUR}h !`);
    const announceMessageId = await GamesForumService.announce(
      client,
      `💰 **Le Juste Prix est lancé !** Propose ton nombre avant ${JP_REVEAL_HOUR}h → <#${post.id}>`,
    );

    await JustePrixRepository.setActive({
      threadId: post.id,
      messageId: message.id,
      target,
      endsAt,
      announceMessageId,
    });
    signalHubActivityChanged();
    this.livePanel = null;
    this.panelFor(client, post.id, message.id);
    this.scheduleTimer(client, endsAt, () => this.resolve(client));

    LogService.info(`Juste Prix lancé dans <#${post.id}> (cible ${target}, révélation ${JP_REVEAL_HOUR}h)`, {
      feature: LOG_FEATURE,
      title: '💰 Spawn',
    }).catch(() => {});
  }

  static async handleMessage(message: Message, client: BotClient): Promise<void> {
    if (message.author.bot) return;
    if (!message.inGuild()) return;

    const state = await JustePrixRepository.get();
    if (!state?.activeThreadId || !state.activeTarget) return;
    if (message.channel.id !== state.activeThreadId) return;
    if (state.activeEndsAt && state.activeEndsAt.getTime() <= Date.now()) return;

    const num = Number(message.content.trim());
    if (!Number.isInteger(num) || num < JP_NUMBER_MIN || num > JP_NUMBER_MAX) return;

    await message.delete().catch(() => {});

    const taken = Object.entries(state.guesses ?? {}).some(([userId, g]) => userId !== message.author.id && g.value === num);
    if (taken) {
      await this.sendTransientNotice(message, `🔄 <@${message.author.id}> ce nombre est déjà pris, tente autre chose !`);
      return;
    }

    const isUpdate = Boolean(state.guesses?.[message.author.id]);
    await JustePrixRepository.setGuess(message.author.id, num);
    if (!isUpdate) await UserService.recordArcadeAttempt(message.author.id, 'justePrix' as any);
    if (!isUpdate) void this.refreshParticipants(client, state);
  }

  static async resolve(client: BotClient): Promise<void> {
    const state = await JustePrixRepository.get();
    if (!state?.activeThreadId || !state.activeTarget) return;

    const target = state.activeTarget;
    const ranking = rankGuesses(state.guesses ?? {}, target);
    const winner = ranking[0];
    let rewardSummary: string | undefined;

    if (winner) {
      const exact = winner.diff === 0;
      const packs = JP_REWARD_CLOSEST.expeditions + (exact ? JP_EXACT_BONUS_EXPEDITIONS : 0);
      await UserService.updateUserMoney(winner.userId, JP_REWARD_CLOSEST.money, 'Juste Prix — gain');
      await LevelingService.giveXpDirectly(client, winner.userId, JP_REWARD_CLOSEST.xp);
      const expeditions = await awardExpeditions(winner.userId, packs, { gameWin: true, reason: 'Juste prix — victoire' });
      rewardSummary = expeditions.summary;
      await UserService.recordArcadeWin(winner.userId, 'justePrix' as any);
      await GameResultRepository.record('justePrix', winner.userId, 1, { exact, diff: winner.diff, players: ranking.length });
      await ArcadeStatsService.incrementTotalGames('justePrix');

      for (const { userId } of ranking.slice(1)) {
        await addFragmentsAndAward(userId, JP_PARTICIPATION_FRAGMENTS).catch(() => {});
      }

      LogService.success(
        `<@${winner.userId}> gagne le Juste Prix (cible **${target}**, proposé **${winner.value}**)${exact ? ' — EXACT 🎯' : ''}`,
        { feature: LOG_FEATURE, title: '🏆 Gagnant' },
      ).catch(() => {});
    }

    await this.showFinalPanel(client, state, { phase: 'finished', target, ranking, rewardSummary });
    await this.lockThread(client, state.activeThreadId);
    await GamesForumService.deleteAnnounce(client, state.announceMessageId);
    await JustePrixRepository.clearActive();
    signalHubActivityChanged();
  }

  private static async lockThread(client: BotClient, channelId: string): Promise<void> {
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (channel?.isThread()) await channel.setLocked(true).catch(() => {});
  }
}
