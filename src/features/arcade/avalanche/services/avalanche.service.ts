import { Message, MessageFlags } from 'discord.js';
import { toZonedTime } from 'date-fns-tz';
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
import { AvalancheRepository } from '../repositories/avalanche.repository';
import type { IAvalancheStateDoc } from '../models/avalanche-state.model';
import { discordPanelMessages } from '../../../../shared/discord/panel-messages';
import {
  AVALANCHE_ELIMINATION_END_HOUR,
  AVALANCHE_ELIMINATION_START_HOUR,
  AVALANCHE_MIN_PLAYERS,
  AVALANCHE_NUMBER_MAX,
  AVALANCHE_NUMBER_MIN,
  AVALANCHE_PARTICIPATION_FRAGMENTS,
  AVALANCHE_REGISTRATION_END_HOUR,
  AVALANCHE_REWARD,
} from '../constants/avalanche.constants';
import { buildAvalanchePanel, panelViewFromState, rosterOf, survivorsOf, type AvalanchePanelView, type AvalanchePlayer } from './avalanche-panel';
import { AvalancheLivePanel, type PanelFrame } from './avalanche-live-panel';
import { registerAvalancheEntry } from './avalanche-registration';
import { GameMessageCleaner } from '../../../../shared/discord/game-message-cleaner';
import { signalHubActivityChanged } from '../../../../shared/games/games-hub-signal';

const TZ = 'Europe/Paris';
const LOG_FEATURE = '🏔️ Avalanche';

function todayKeyParis(): string {
  const p = toZonedTime(new Date(), TZ);
  return `${p.getFullYear()}-${String(p.getMonth() + 1).padStart(2, '0')}-${String(p.getDate()).padStart(2, '0')}`;
}

const PANEL_MIN_EDIT_INTERVAL_MS = 1500;

const frameOf = (view: AvalanchePanelView): PanelFrame<AvalanchePlayer[]> => ({
  panel: buildAvalanchePanel(view),
  shown: view.phase === 'registration' ? rosterOf(view).listed : [],
});

export class AvalancheService {
  private static async isEnabled(): Promise<boolean> {
    const appConfig = await AppConfigService.getOrCreateConfig();
    return (appConfig.features.arcade as any)?.avalanche?.enabled ?? true;
  }

  private static livePanel: AvalancheLivePanel<AvalanchePlayer[]> | null = null;
  private static readonly entryCleaner = new GameMessageCleaner(
    (channelId) =>
      void LogService.warning(
        `Il me manque *Gérer les messages* dans <#${channelId}> : les positions envoyées restent dans le salon le temps des inscriptions. Le panneau, lui, est à jour.`,
        { feature: LOG_FEATURE, title: '⚠️ Permission manquante' },
      ).catch(() => {}),
    (error) =>
      void LogService.warning(`Position envoyée non supprimée : ${error instanceof Error ? error.message : String(error)}`, {
        feature: LOG_FEATURE,
        title: '⚠️ Suppression',
      }).catch(() => {}),
  );

  private static panelFor(client: BotClient, channelId: string, messageId: string | null): AvalancheLivePanel<AvalanchePlayer[]> {
    if (this.livePanel?.channelId === channelId) return this.livePanel;
    this.livePanel = new AvalancheLivePanel({
      messages: discordPanelMessages(client),
      channelId,
      messageId,
      minIntervalMs: PANEL_MIN_EDIT_INTERVAL_MS,
      onRecreated: (id) => AvalancheRepository.setMessageId(id),
      onError: (err) => {
        LogService.warning(`Panneau de l'avalanche non mis à jour : ${err instanceof Error ? err.message : String(err)}`, {
          feature: LOG_FEATURE,
          title: '⚠️ Panneau',
        }).catch(() => {});
      },
    });
    return this.livePanel;
  }

  private static refreshFromState(client: BotClient, state: IAvalancheStateDoc): Promise<AvalanchePlayer[] | null> {
    return this.panelFor(client, state.activeThreadId!, state.activeMessageId ?? null).refresh(async () => {
      const fresh = await AvalancheRepository.get();
      return fresh?.activeThreadId === state.activeThreadId ? frameOf(panelViewFromState(fresh)) : null;
    });
  }

  private static async showFinalPanel(client: BotClient, state: IAvalancheStateDoc, view: AvalanchePanelView): Promise<void> {
    await this.panelFor(client, state.activeThreadId!, state.activeMessageId ?? null).finish(async () => frameOf(view));
    this.livePanel = null;
  }

  static async planDay(client: BotClient): Promise<void> {
    const state = await AvalancheRepository.getOrCreate();
    if (state.activeThreadId) {
      await this.rehydrate(client);
      return;
    }

    const today = todayKeyParis();
    if (state.lastPlanDate === today) return;
    await AvalancheRepository.setLastPlanDate(today);

    if (!(await ArcadeScheduleService.isToday(client, 'avalanche'))) {
      LogService.info("Pas d'avalanche aujourd'hui (planning).", {
        feature: LOG_FEATURE,
        title: '🗓️ Planification du jour',
      }).catch(() => {});
      return;
    }

    await this.spawn(client);
  }

  static async rehydrate(client: BotClient): Promise<void> {
    const state = await AvalancheRepository.get();
    if (!state?.activeThreadId) {
      await this.planDay(client);
      return;
    }

    if ((state.eliminationTimes ?? []).length === 0) {
      const endsAt = state.registrationEndsAt?.getTime() ?? 0;
      if (endsAt <= Date.now()) await this.closeRegistration(client);
      else this.scheduleTimer(state.registrationEndsAt!, () => this.closeRegistration(client));
      return;
    }

    this.scheduleNextElimination(client, state);
  }

  private static scheduleTimer(date: Date, action: () => Promise<void>): void {
    const delay = Math.max(date.getTime() - Date.now(), 0);
    setTimeout(() => {
      action().catch((err) => console.error('[Avalanche] timer error:', err));
    }, delay);
  }

  private static scheduleNextElimination(client: BotClient, state: IAvalancheStateDoc): void {
    const done = (state.eliminatedNumbers ?? []).length;
    const next = (state.eliminationTimes ?? [])[done];
    if (!next) return;
    this.scheduleTimer(new Date(next), () => this.runElimination(client));
  }

  static async spawn(client: BotClient): Promise<void> {
    if (!(await this.isEnabled())) return;

    const state = await AvalancheRepository.getOrCreate();
    if (state.activeThreadId) return;

    const registrationEndsAt = todayAtParis(AVALANCHE_REGISTRATION_END_HOUR);
    if (registrationEndsAt.getTime() <= Date.now()) return;

    const destination = await resolveGameChannel(client, 'avalanche');
    if (!destination) {
      LogService.warning('Ni salon des jeux ni post forum 🏔️ Avalanche utilisable, partie annulée (configure le salon ou le forum des jeux).', {
        feature: LOG_FEATURE,
        title: '⚠️ Spawn annulé',
      }).catch(() => {});
      return;
    }
    const post = destination.channel;

    await GamesForumService.setThreadLocked(client, post.id, false);
    const message = await post.send({
      components: [buildAvalanchePanel({ phase: 'registration', registrationEndsAt, players: [], eliminations: [] })],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
    await GamesForumService.pingGameRole(
      post,
      'avalanche',
      `Une avalanche se prépare — prends ta position (${AVALANCHE_NUMBER_MIN}-${AVALANCHE_NUMBER_MAX}) avant ${AVALANCHE_REGISTRATION_END_HOUR}h !`,
    );
    const announceMessageId = await GamesForumService.announce(
      client,
      `🏔️ **L'Avalanche gronde !** Prends ta position avant ${AVALANCHE_REGISTRATION_END_HOUR}h, dernier debout à ${AVALANCHE_ELIMINATION_END_HOUR}h → <#${post.id}>`,
    );

    await AvalancheRepository.setActive({
      threadId: post.id,
      messageId: message.id,
      registrationEndsAt,
      announceMessageId,
    });
    signalHubActivityChanged();
    this.livePanel = null;
    this.entryCleaner.newGame();
    this.panelFor(client, post.id, message.id);
    this.scheduleTimer(registrationEndsAt, () => this.closeRegistration(client));

    LogService.info(`Avalanche lancée dans <#${post.id}> (clôture ${AVALANCHE_REGISTRATION_END_HOUR}h, fin ${AVALANCHE_ELIMINATION_END_HOUR}h)`, {
      feature: LOG_FEATURE,
      title: '🏔️ Spawn',
    }).catch(() => {});
  }

  static async handleMessage(message: Message, client: BotClient): Promise<void> {
    if (message.author.bot) return;
    if (!message.inGuild()) return;

    const state = await AvalancheRepository.get();
    if (!state?.activeThreadId) return;
    if (message.channel.id !== state.activeThreadId) return;
    if ((state.eliminationTimes ?? []).length > 0) return;
    if (!state.registrationEndsAt || state.registrationEndsAt.getTime() <= Date.now()) return;

    const threadId = state.activeThreadId;
    await registerAvalancheEntry(
      {
        authorId: message.author.id,
        content: message.content,
        channelId: message.channelId,
        delete: () => message.delete(),
        react: (emoji) => message.react(emoji),
        reply: (options) => message.reply(options),
      },
      {
        claim: (userId, num) => AvalancheRepository.claimNumber(threadId, userId, num),
        recordFirstEntry: (userId) => UserService.recordArcadeAttempt(userId, 'avalanche'),
        showPlayers: () => this.refreshFromState(client, state),
        removeEntry: (entry) => this.entryCleaner.remove(entry),
      },
    );
  }

  static async closeRegistration(client: BotClient): Promise<void> {
    const state = await AvalancheRepository.get();
    if (!state?.activeThreadId || (state.eliminationTimes ?? []).length > 0) return;

    const players = Object.entries(state.players ?? {});

    if (players.length < AVALANCHE_MIN_PLAYERS) {
      await this.showFinalPanel(client, state, { ...panelViewFromState(state), phase: 'cancelled' });
      await this.lockThread(client, state.activeThreadId);
      await GamesForumService.deleteAnnounce(client, state.announceMessageId);
      await AvalancheRepository.clearActive();
      signalHubActivityChanged();
      LogService.info(`Avalanche annulée : ${players.length} inscrit(s) seulement.`, {
        feature: LOG_FEATURE,
        title: '🌫️ Annulée',
      }).catch(() => {});
      return;
    }

    const start = todayAtParis(AVALANCHE_ELIMINATION_START_HOUR).getTime();
    const end = todayAtParis(AVALANCHE_ELIMINATION_END_HOUR).getTime();
    const n = players.length - 1;
    const times: Date[] = n === 1
      ? [new Date(start)]
      : Array.from({ length: n }, (_, i) => new Date(start + (i * (end - start)) / (n - 1)));
    await AvalancheRepository.setEliminationTimes(times);
    signalHubActivityChanged();
    void this.refreshFromState(client, state);

    const fresh = await AvalancheRepository.get();
    if (fresh) this.scheduleNextElimination(client, fresh);

    LogService.info(`Inscriptions closes : ${players.length} joueurs, ${n} élimination(s) jusqu'à ${AVALANCHE_ELIMINATION_END_HOUR}h.`, {
      feature: LOG_FEATURE,
      title: '🔒 Clôture',
    }).catch(() => {});
  }

  private static async lockThread(client: BotClient, channelId: string | undefined): Promise<void> {
    if (!channelId) return;
    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (channel?.isThread()) await channel.setLocked(true).catch(() => {});
  }

  private static async runElimination(client: BotClient): Promise<void> {
    const state = await AvalancheRepository.get();
    if (!state?.activeThreadId || (state.eliminationTimes ?? []).length === 0) return;

    const survivors = survivorsOf(panelViewFromState(state));
    if (survivors.length <= 1) {
      await this.crown(client, state);
      return;
    }

    const victim = survivors[Math.floor(Math.random() * survivors.length)];
    await AvalancheRepository.addEliminated(victim.num);
    const fresh = await AvalancheRepository.get();

    if (survivors.length - 1 === 1) {
      await this.crown(client, fresh ?? state, survivors.find((s) => s.num !== victim.num));
      return;
    }

    void this.refreshFromState(client, state);
    if (fresh) this.scheduleNextElimination(client, fresh);
  }

  private static async crown(client: BotClient, state: IAvalancheStateDoc, winnerOverride?: AvalanchePlayer): Promise<void> {
    const view = panelViewFromState(state);
    const winner = winnerOverride ?? survivorsOf(view)[0];
    const playerCount = view.players.length;

    if (winner) {
      await UserService.updateUserMoney(winner.userId, AVALANCHE_REWARD.money, 'Avalanche — gain');
      await LevelingService.giveXpDirectly(client, winner.userId, AVALANCHE_REWARD.xp);
      const expeditions = await awardExpeditions(winner.userId, AVALANCHE_REWARD.expeditions, { gameWin: true, reason: 'Avalanche — victoire' });
      await UserService.recordArcadeWin(winner.userId, 'avalanche');
      await GameResultRepository.record('avalanche', winner.userId, 1, { players: playerCount, position: winner.num });
      await ArcadeStatsService.incrementTotalGames('avalanche');

      for (const { userId } of view.players.filter((p) => p.userId !== winner.userId)) {
        await addFragmentsAndAward(userId, AVALANCHE_PARTICIPATION_FRAGMENTS).catch(() => {});
      }

      await this.showFinalPanel(client, state, { ...view, phase: 'finished', winner, rewardSummary: expeditions.summary });

      LogService.success(
        `<@${winner.userId}> survit à l'avalanche (position **${winner.num}**, ${playerCount} joueurs) — +${AVALANCHE_REWARD.money} 💰 · +${AVALANCHE_REWARD.xp} XP · ${expeditions.summary}`,
        { feature: LOG_FEATURE, title: '🏆 Survivant' },
      ).catch(() => {});
    }

    await this.lockThread(client, state.activeThreadId);
    await GamesForumService.deleteAnnounce(client, state.announceMessageId);
    await AvalancheRepository.clearActive();
    signalHubActivityChanged();
  }
}
