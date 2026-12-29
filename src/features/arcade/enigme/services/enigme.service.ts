import {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ContainerBuilder,
  Message,
  MessageFlags,
  ModalBuilder,
  ModalSubmitInteraction,
  SeparatorBuilder,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
  Guild,
  type Client,
} from 'discord.js';
import { BotClient } from '../../../../bot/client';
import { getGuildId } from '../../../../shared/guild';
import { todayAtParis } from '../../../../shared/time/day-split';
import { LogService } from '../../../../shared/logs/logs.service';
import { GamesForumService } from '../../../discord/services/games-forum.service';
import { resolveGameChannel } from '../../../../shared/games/game-channel';
import { AppConfigService } from '../../../discord/services/app-config.service';
import { UserService } from '../../../user/services/user.service';
import { LevelingService } from '../../../leveling/services/leveling.service';
import { awardExpeditions, addFragmentsAndAward } from '../../../peak-hunters/services/expedition.service';
import { ArcadeStatsService } from '../../services/arcade-stats.service';
import { ArcadeScheduleService } from '../../schedule/services/arcade-schedule.service';
import { GameResultRepository } from '../../results/repositories/game-result.repository';
import { EnigmeRepository } from '../repositories/enigme.repository';
import type { IEnigmeStateDoc, Solver } from '../models/enigme-state.model';
import { EnigmeBankService, ENIGME_TYPE_LABELS, riddleKey } from './enigme-bank.service';
import { podiumSolvers, rankSolvers } from './enigme-ranking';
import { buildChronosFile, CHRONOS_FILE_NAME } from './enigme-recap';
import { buildEnigmePanel, hiddenChronos, type EnigmeFinishedView } from './enigme-panel';
import {
  ENIGME_ACCENT_COLOR,
  ENIGME_BUTTON_ID,
  ENIGME_CHRONOS_BUTTON_PREFIX,
  ENIGME_HINT_BUTTON_ID,
  ENIGME_MAX_ATTEMPTS,
  ENIGME_MODAL_ID,
  ENIGME_PARTICIPATION_FRAGMENTS,
  ENIGME_PODIUM_REWARDS,
  ENIGME_REVEAL_HOUR,
  ENIGME_SOLVER_FRAGMENTS,
  ENIGME_SPAWN_HOUR,
} from '../constants/enigme.constants';
import { discordPanelMessages } from '../../../../shared/discord/panel-messages';
import { LivePanel } from '../../../../shared/discord/live-panel';
import { signalHubActivityChanged } from '../../../../shared/games/games-hub-signal';
import { GAME_OUTCOME_TTL_MS, gameOutcome } from '../../../../shared/discord/ephemeral-outcome';

const LOG_FEATURE = '🧩 Énigme';
const PANEL_MIN_EDIT_INTERVAL_MS = 1500;
const ENDED = "L'énigme est terminée.";
const ALREADY_FOUND = '✅ Tu as déjà trouvé, bravo ! Rendez-vous à la révélation.';

type OpenEnigme = IEnigmeStateDoc & { activeThreadId: string; riddle: NonNullable<IEnigmeStateDoc['riddle']> };

const isOpen = (state: IEnigmeStateDoc | null): state is OpenEnigme =>
  Boolean(state?.activeThreadId && state.riddle && !(state.endsAt && state.endsAt.getTime() <= Date.now()));

export class EnigmeService {
  private static async isEnabled(): Promise<boolean> {
    const appConfig = await AppConfigService.getOrCreateConfig();
    return (appConfig.features.arcade as any)?.enigme?.enabled ?? true;
  }

  private static livePanel: LivePanel | null = null;

  private static panelFor(client: Client, channelId: string, messageId: string | null): LivePanel {
    if (this.livePanel?.channelId === channelId) return this.livePanel;
    this.livePanel = new LivePanel({
      messages: discordPanelMessages(client),
      channelId,
      messageId,
      minIntervalMs: PANEL_MIN_EDIT_INTERVAL_MS,
      onRecreated: (id) => EnigmeRepository.setMessageId(id),
      onError: (err) => {
        LogService.warning(`Panneau de l'énigme non mis à jour : ${err instanceof Error ? err.message : String(err)}`, {
          feature: LOG_FEATURE,
          title: '⚠️ Panneau',
        }).catch(() => {});
      },
    });
    return this.livePanel;
  }

  private static refreshSolvers(client: Client, state: IEnigmeStateDoc): Promise<void> {
    return this.panelFor(client, state.activeThreadId!, state.activeMessageId ?? null).refresh(async () => {
      const fresh = await EnigmeRepository.get();
      if (fresh?.activeThreadId !== state.activeThreadId || !fresh?.riddle || !fresh.endsAt) return null;
      return buildEnigmePanel({ phase: 'open', riddle: fresh.riddle, endsAt: fresh.endsAt, startedAt: fresh.startedAt, solvers: fresh.solvers ?? [] });
    });
  }

  private static async showFinalPanel(client: BotClient, state: IEnigmeStateDoc, view: EnigmeFinishedView): Promise<void> {
    await this.panelFor(client, state.activeThreadId!, state.activeMessageId ?? null).finish(async () => buildEnigmePanel(view));
  }

  private static buildPlayRow(usedHint: boolean): ActionRowBuilder<ButtonBuilder> {
    return new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(ENIGME_BUTTON_ID)
        .setLabel('Répondre')
        .setEmoji('🧩')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(ENIGME_HINT_BUTTON_ID)
        .setLabel(usedHint ? 'Indice utilisé — hors podium' : "Indice (abandonne le podium)")
        .setEmoji('💡')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(usedHint),
    );
  }

  /** Ce que voit un joueur qui ne peut plus répondre, null tant qu'il lui reste un essai. */
  private static closedFor(state: IEnigmeStateDoc, userId: string): string | null {
    if ((state.solvers ?? []).some((s) => s.userId === userId)) return ALREADY_FOUND;
    if ((state.attempts?.[userId] ?? 0) >= ENIGME_MAX_ATTEMPTS) return `❌ Tu as épuisé tes ${ENIGME_MAX_ATTEMPTS} essais. Réponse à ${ENIGME_REVEAL_HOUR}h !`;
    return null;
  }

  private static buildRiddleView(state: IEnigmeStateDoc, usedHint: boolean, notice?: string): ContainerBuilder {
    const riddle = state.riddle!;
    const container = new ContainerBuilder()
      .setAccentColor(ENIGME_ACCENT_COLOR)
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(`# 🧩 ÉNIGME\n-# ${ENIGME_TYPE_LABELS[riddle.type]}`))
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(riddle.question));

    if (usedHint) {
      container
        .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(`💡 **Indice :** ${riddle.hint}`));
    }

    container
      .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(
        usedHint
          ? `⏱️ Ton chrono tourne, dévoilé à la révélation · 💡 indice pris, tu joues pour les fragments.`
          : `⏱️ Ton chrono tourne, dévoilé à la révélation · l'indice te sort du podium, à toi de voir.`,
      ));
    if (notice) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(notice));
    return container;
  }

  /** Le podium se joue au chrono personnel, pas à l'ordre d'arrivée. */
  private static podiumSolvers(state: IEnigmeStateDoc): Solver[] {
    return podiumSolvers(state.solvers ?? [], state.startedAt);
  }

  private static rankSolvers(state: IEnigmeStateDoc): Solver[] {
    return rankSolvers(state.solvers ?? [], state.startedAt);
  }

  private static async buildChronosText(guild: Guild | null, state: IEnigmeStateDoc): Promise<string> {
    const ranked = this.rankSolvers(state);
    if (guild) await guild.members.fetch({ user: ranked.map((s) => s.userId) }).catch(() => null);
    const nameOf = (userId: string) => guild?.members.cache.get(userId)?.displayName ?? guild?.client.users.cache.get(userId)?.username ?? userId;
    const title = `Énigme du ${state.startedAt?.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }) ?? ''} · réponse : ${state.riddle!.answers[0]}`;
    return buildChronosFile(title, ranked, this.podiumSolvers(state).map((s) => s.userId), nameOf);
  }

  static async handleChronos(interaction: ButtonInteraction): Promise<void> {
    const key = interaction.customId.slice(ENIGME_CHRONOS_BUTTON_PREFIX.length);
    const last = (await EnigmeRepository.get())?.lastChronos;
    if (!last || last.key !== key) {
      await interaction.reply({ content: 'Ces chronos ne sont plus disponibles.', flags: MessageFlags.Ephemeral });
      return;
    }
    await interaction.reply({
      content: '⏱️ Le classement complet des chronos :',
      files: [new AttachmentBuilder(Buffer.from(last.file, 'utf8'), { name: CHRONOS_FILE_NAME })],
      flags: MessageFlags.Ephemeral,
    });
  }

  /** Une énigme en cours se joue en secret : dans son salon, les messages des joueurs sont retirés pour ne rien divulguer. */
  static async removeSpoilerMessage(message: Message): Promise<boolean> {
    if (message.author.bot) return false;
    const state = await EnigmeRepository.get();
    if (!state?.activeThreadId || state.activeThreadId !== message.channelId) return false;
    if (state.endsAt && state.endsAt.getTime() <= Date.now()) return false;
    await message.delete().catch(() => {});
    return true;
  }

  static async planDay(client: BotClient): Promise<void> {
    const state = await EnigmeRepository.getOrCreate();

    if (state.activeThreadId) await this.resolve(client);
    if (state.nextSpawnAt && state.nextSpawnAt.getTime() > Date.now()) return;

    if (!(await ArcadeScheduleService.isToday(client, 'enigme'))) {
      LogService.info("Pas d'énigme aujourd'hui (planning).", { feature: LOG_FEATURE, title: '🗓️ Planification du jour' }).catch(() => {});
      return;
    }

    const nextSpawnAt = todayAtParis(ENIGME_SPAWN_HOUR);
    await EnigmeRepository.setNextSpawn(nextSpawnAt);
    this.scheduleTimer(nextSpawnAt, () => this.spawn(client));

    const unix = Math.floor(nextSpawnAt.getTime() / 1000);
    LogService.info(`Énigme programmée <t:${unix}:T> (<t:${unix}:R>)`, { feature: LOG_FEATURE, title: '🗓️ Planification du jour' }).catch(() => {});
  }

  static async rehydrate(client: BotClient): Promise<void> {
    const state = await EnigmeRepository.get();
    if (!state) return;

    if (state.activeThreadId && state.endsAt) {
      if (state.endsAt.getTime() <= Date.now()) {
        await this.resolve(client);
        return;
      }
      this.scheduleTimer(state.endsAt, () => this.resolve(client));
      return;
    }

    if (state.nextSpawnAt) {
      if (state.nextSpawnAt.getTime() <= Date.now()) await this.spawn(client);
      else this.scheduleTimer(state.nextSpawnAt, () => this.spawn(client));
    }
  }

  private static scheduleTimer(date: Date, action: () => Promise<void>): void {
    const delay = Math.max(date.getTime() - Date.now(), 0);
    setTimeout(() => {
      action().catch((err) => console.error('[Enigme] timer error:', err));
    }, delay);
  }

  static async spawn(client: BotClient): Promise<void> {
    if (!(await this.isEnabled())) {
      await EnigmeRepository.setNextSpawn(null);
      return;
    }

    const state = await EnigmeRepository.getOrCreate();
    if (state.activeThreadId) return;

    const destination = await resolveGameChannel(client, 'enigme');
    if (!destination) {
      LogService.warning('Ni salon des jeux ni post forum 🧩 Énigme utilisable, énigme annulée (configure le salon ou le forum des jeux).', { feature: LOG_FEATURE, title: '⚠️ Spawn annulé' }).catch(() => {});
      await EnigmeRepository.setNextSpawn(null);
      return;
    }
    const post = destination.channel;

    const endsAt = todayAtParis(ENIGME_REVEAL_HOUR);
    if (endsAt.getTime() <= Date.now()) {
      await EnigmeRepository.setNextSpawn(null);
      return;
    }

    const riddle = EnigmeBankService.pickRiddle((await EnigmeRepository.get())?.recentRiddleKeys ?? []);
    await GamesForumService.setThreadLocked(client, post.id, false);
    const message = await post.send({
      components: [buildEnigmePanel({ phase: 'open', riddle, endsAt, solvers: [] })],
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: { parse: [] },
    });
    await GamesForumService.pingGameRole(post, 'enigme', `Une énigme vient de tomber (${ENIGME_TYPE_LABELS[riddle.type]}) — ton chrono part quand tu l'ouvres, révélation à ${ENIGME_REVEAL_HOUR}h !`);
    const announceMessageId = await GamesForumService.announce(
      client,
      `🧩 **L'énigme du jour est là !** ${ENIGME_TYPE_LABELS[riddle.type]} · révélation à ${ENIGME_REVEAL_HOUR}h → <#${post.id}>`,
    );

    await EnigmeRepository.setActive({ threadId: post.id, messageId: message.id, riddle, riddleKey: riddleKey(riddle), endsAt, announceMessageId });
    signalHubActivityChanged();
    this.livePanel = null;
    this.panelFor(client, post.id, message.id);
    this.scheduleTimer(endsAt, () => this.resolve(client));

    LogService.info(`Énigme lancée dans <#${post.id}> (${ENIGME_TYPE_LABELS[riddle.type]}, réponse **${riddle.answers[0]}**)`, { feature: LOG_FEATURE, title: '🧩 Spawn' }).catch(() => {});
  }

  static async handleReveal(interaction: ButtonInteraction): Promise<void> {
    const outcome = gameOutcome(interaction, GAME_OUTCOME_TTL_MS);
    const state = await EnigmeRepository.get();
    if (!isOpen(state)) return outcome.finish({ text: ENDED });

    const userId = interaction.user.id;
    await EnigmeRepository.revealFor(userId);
    const usedHint = Boolean(state.hintedAt?.[userId]);
    const view = this.buildRiddleView(state, usedHint);
    await outcome.keep(this.closedFor(state, userId) ? [view] : [view, this.buildPlayRow(usedHint)]);
  }

  static async handleHint(interaction: ButtonInteraction): Promise<void> {
    const outcome = gameOutcome(interaction, GAME_OUTCOME_TTL_MS);
    const state = await EnigmeRepository.get();
    if (!isOpen(state)) return outcome.finish({ text: ENDED });

    const userId = interaction.user.id;
    const closed = this.closedFor(state, userId);
    if (closed) return outcome.finish({ text: closed, accentColor: ENIGME_ACCENT_COLOR });

    await EnigmeRepository.takeHint(userId);
    await outcome.keep([this.buildRiddleView(state, true), this.buildPlayRow(true)]);
  }

  static async handleButton(interaction: ButtonInteraction): Promise<void> {
    const outcome = gameOutcome(interaction, GAME_OUTCOME_TTL_MS);
    const state = await EnigmeRepository.get();
    if (!isOpen(state)) return outcome.finish({ text: ENDED });

    const userId = interaction.user.id;
    const closed = this.closedFor(state, userId);
    if (closed) return outcome.finish({ text: closed, accentColor: ENIGME_ACCENT_COLOR });

    const remaining = ENIGME_MAX_ATTEMPTS - (state.attempts?.[userId] ?? 0);
    const modal = new ModalBuilder()
      .setCustomId(ENIGME_MODAL_ID)
      .setTitle(`🧩 Ta réponse (${remaining} essai${remaining > 1 ? 's' : ''} restant${remaining > 1 ? 's' : ''})`)
      .addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId('answer')
            .setLabel('Réponse')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('Un mot, un nombre, un titre…')
            .setMinLength(1)
            .setMaxLength(80)
            .setRequired(true),
        ),
      );
    await interaction.showModal(modal);
  }

  static async handleModal(interaction: ModalSubmitInteraction): Promise<void> {
    const outcome = await gameOutcome(interaction, GAME_OUTCOME_TTL_MS).defer();
    const state = await EnigmeRepository.get();
    if (!isOpen(state)) return outcome.finish({ text: ENDED });

    const userId = interaction.user.id;
    const closed = this.closedFor(state, userId);
    if (closed) return outcome.finish({ text: closed, accentColor: ENIGME_ACCENT_COLOR });

    const attempt = await EnigmeRepository.claimAttempt(userId, state.activeThreadId, ENIGME_MAX_ATTEMPTS);
    if (attempt === null) {
      const fresh = await EnigmeRepository.get();
      return outcome.finish({ text: (isOpen(fresh) && this.closedFor(fresh, userId)) || ENDED, accentColor: ENIGME_ACCENT_COLOR });
    }
    if (attempt === 1) await UserService.recordArcadeAttempt(userId, 'enigme');

    const usedHint = Boolean(state.hintedAt?.[userId]);
    if (!EnigmeBankService.isCorrect(state.riddle, interaction.fields.getTextInputValue('answer'))) {
      const left = ENIGME_MAX_ATTEMPTS - attempt;
      if (left <= 0) {
        outcome.claim();
        return outcome.finish({ text: `❌ Ce n'est pas ça, et c'était ton dernier essai. Réponse à ${ENIGME_REVEAL_HOUR}h !`, accentColor: ENIGME_ACCENT_COLOR });
      }
      const notice = `❌ Ce n'est pas ça. Il te reste **${left}** essai${left > 1 ? 's' : ''}.`;
      return outcome.keep([this.buildRiddleView(state, usedHint, notice), this.buildPlayRow(usedHint)]);
    }

    const now = new Date();
    const startedFrom = state.revealedAt?.[userId] ?? state.startedAt ?? now;
    const durationMs = now.getTime() - new Date(startedFrom).getTime();
    if (!(await EnigmeRepository.addSolver(userId, now, durationMs, usedHint))) {
      return outcome.finish({ text: ALREADY_FOUND, accentColor: ENIGME_ACCENT_COLOR });
    }
    outcome.claim();
    void this.refreshSolvers(interaction.client, state);
    await outcome.finish({
      text: usedHint
        ? `✅ **Trouvé**, mais avec l'indice 💡 — hors podium. Ton chrono est enregistré et tu repars avec **${ENIGME_SOLVER_FRAGMENTS}** fragments à ${ENIGME_REVEAL_HOUR}h.`
        : `✅ **Trouvé sans indice 🧠 !** Ton chrono est enregistré : tous les chronos et le podium sont dévoilés à la révélation de ${ENIGME_REVEAL_HOUR}h.`,
      accentColor: ENIGME_ACCENT_COLOR,
    });
  }

  static async resolve(client: BotClient): Promise<void> {
    const state = await EnigmeRepository.get();
    if (!state?.activeThreadId || !state.riddle) return;

    const solvers = this.rankSolvers(state);
    const solverIds = new Set(solvers.map((s) => s.userId));
    const winners = this.podiumSolvers(state);
    const winnerIds = new Set(winners.map((s) => s.userId));
    const triedCount = Object.keys(state.attempts ?? {}).length;

    const podiumRewardSummaries: string[] = [];
    for (const [i, solver] of winners.entries()) {
      const reward = ENIGME_PODIUM_REWARDS[i];
      await UserService.updateUserMoney(solver.userId, reward.money, 'Énigme — gain');
      await LevelingService.giveXpDirectly(client, solver.userId, reward.xp);
      const expeditions = await awardExpeditions(solver.userId, reward.expeditions, { gameWin: i === 0, reason: 'Énigme — podium' });
      await GameResultRepository.record('enigme', solver.userId, i + 1, { timeMs: solver.durationMs, type: state.riddle.type, players: triedCount });
      podiumRewardSummaries.push(expeditions.summary);
    }
    for (const solver of solvers.filter((s) => !winnerIds.has(s.userId))) {
      await addFragmentsAndAward(solver.userId, ENIGME_SOLVER_FRAGMENTS).catch(() => {});
    }
    for (const userId of Object.keys(state.attempts ?? {})) {
      if (!solverIds.has(userId)) await addFragmentsAndAward(userId, ENIGME_PARTICIPATION_FRAGMENTS).catch(() => {});
    }
    if (winners[0]) await UserService.recordArcadeWin(winners[0].userId, 'enigme');
    await ArcadeStatsService.incrementTotalGames('enigme');

    const view: EnigmeFinishedView = {
      phase: 'finished',
      riddle: state.riddle,
      startedAt: state.startedAt,
      solvers: state.solvers ?? [],
      triedCount,
      podiumRewardSummaries,
    };
    if (hiddenChronos(view).length > 0) {
      const guild = await client.guilds.fetch(getGuildId()).catch(() => null);
      const key = String(state.startedAt?.getTime() ?? Date.now());
      const stored = await EnigmeRepository.setLastChronos({ key, file: await this.buildChronosText(guild, state) }).then(() => true, () => false);
      if (stored) view.chronosKey = key;
    }

    await this.showFinalPanel(client, state, view);
    const channel = await client.channels.fetch(state.activeThreadId).catch(() => null);
    if (channel?.isThread()) await channel.setLocked(true).catch(() => {});

    await GamesForumService.deleteAnnounce(client, state.announceMessageId);
    await EnigmeRepository.clearActive();
    signalHubActivityChanged();

    LogService.success(
      `Énigme terminée (réponse **${state.riddle.answers[0]}**) — ${solvers.length} bonne${solvers.length > 1 ? 's' : ''} réponse${solvers.length > 1 ? 's' : ''}, ${triedCount} participant(s).`,
      { feature: LOG_FEATURE, title: '🏁 Révélation' },
    ).catch(() => {});
  }
}
