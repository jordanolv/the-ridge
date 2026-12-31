import {
  ButtonInteraction,
  ChatInputCommandInteraction,
  type InteractionEditReplyOptions,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  StringSelectMenuInteraction,
} from 'discord.js';
import { BotClient } from '../../../bot/client';
import { discordFiles, optionalBanner } from '../../../shared/discord/banners';
import type { PanelFile } from '../../../shared/discord/panel-messages';
import { canShowActivityButton } from '../../../shared/refuge/refuge-contextual-buttons';
import { isAttachmentRejectedDiscordError, isSilentDiscordError } from '../../../shared/utils/discord-errors';
import {
  LEADERBOARD_TYPE,
  loadLeaderboardData,
  parseLeaderboardButtonId,
  parseLeaderboardSelectValue,
  renderLeaderboardCard,
  type LeaderboardCard,
  type LeaderboardType,
} from '../services/leaderboard.view';

const NO_MENTIONS = { parse: [] };
const NOT_YOUR_LEADERBOARD = '🔒 Ce classement ne t’appartient pas : lance `/leaderboard` pour ouvrir le tien.';
const INVALID_INTERACTION = '❌ Cette action de classement n’est plus valide : lance `/leaderboard` pour en ouvrir un nouveau.';
const UPDATE_FAILED = '❌ Une erreur est survenue lors de la mise à jour du classement.';

type LeaderboardInteraction = ChatInputCommandInteraction | ButtonInteraction | StringSelectMenuInteraction;

export interface LeaderboardHandlerDeps {
  loadData: typeof loadLeaderboardData;
  canShowActivityButton: typeof canShowActivityButton;
  banner: () => PanelFile | null;
}

const defaultDeps: LeaderboardHandlerDeps = {
  loadData: loadLeaderboardData,
  canShowActivityButton,
  banner: () => optionalBanner('leaderboard'),
};

export function canAttachBanner(interaction: LeaderboardInteraction): boolean {
  if (!interaction.inGuild()) return true;
  if ('message' in interaction && interaction.message.flags?.has(MessageFlags.Ephemeral)) return true;
  return interaction.appPermissions?.has(PermissionFlagsBits.AttachFiles) ?? false;
}

function isOwner(interaction: ButtonInteraction | StringSelectMenuInteraction): boolean {
  const ownerId = interaction.message.interactionMetadata?.user.id;
  if (ownerId) return ownerId === interaction.user.id;
  return interaction.message.flags?.has(MessageFlags.Ephemeral) ?? false;
}

export function createLeaderboardHandlers(deps: LeaderboardHandlerDeps = defaultDeps) {
  const latestSeq = new Map<string, number>();
  const chains = new Map<string, Promise<void>>();

  async function renderAndEdit(
    interaction: LeaderboardInteraction,
    client: BotClient,
    type: LeaderboardType,
    page: number,
    replaceAttachments: boolean,
    isStale: () => boolean = () => false,
  ): Promise<void> {
    if (isStale()) return;
    const [data, showActivityButton] = await Promise.all([
      deps.loadData(interaction.user, client, type, page),
      deps.canShowActivityButton(interaction.guildId, interaction.channel?.isThread() ?? false),
    ]);
    if (isStale()) return;

    const banner = canAttachBanner(interaction) ? deps.banner() : null;
    const options = { page, navigation: true, audience: 'self' as const, showActivityButton };
    const card = renderLeaderboardCard(data, { ...options, banner });

    const payload = (rendered: LeaderboardCard): InteractionEditReplyOptions => ({
      components: [rendered.container],
      files: discordFiles(rendered.files),
      ...(replaceAttachments ? { attachments: [] } : {}),
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: NO_MENTIONS,
    });

    try {
      await interaction.editReply(payload(card));
    } catch (error) {
      if (!banner || !isAttachmentRejectedDiscordError(error)) throw error;
      if (isStale()) return;
      await interaction.editReply(payload(renderLeaderboardCard(data, { ...options, banner: null })));
    }
  }

  async function rejectIfNotOwner(interaction: ButtonInteraction | StringSelectMenuInteraction): Promise<boolean> {
    if (isOwner(interaction)) return false;
    await interaction.reply({ content: NOT_YOUR_LEADERBOARD, flags: MessageFlags.Ephemeral });
    return true;
  }

  async function reportError(interaction: ButtonInteraction | StringSelectMenuInteraction, error: unknown): Promise<void> {
    if (isSilentDiscordError(error)) return;
    console.error('[Leaderboard] Erreur lors de la mise à jour du classement:', error);
    const payload = { content: UPDATE_FAILED, flags: MessageFlags.Ephemeral as const };
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(payload).catch(() => {});
    } else {
      await interaction.reply(payload).catch(() => {});
    }
  }

  async function runInteractive(
    interaction: ButtonInteraction | StringSelectMenuInteraction,
    client: BotClient,
    resolved: { type: LeaderboardType; page: number } | null,
  ): Promise<void> {
    const key = interaction.message.id || interaction.user.id;
    let seq = 0;

    try {
      if (!resolved) {
        await interaction.reply({ content: INVALID_INTERACTION, flags: MessageFlags.Ephemeral });
        return;
      }
      if (await rejectIfNotOwner(interaction)) return;
      seq = (latestSeq.get(key) ?? 0) + 1;
      latestSeq.set(key, seq);
      await interaction.deferUpdate();
    } catch (error) {
      if (seq > 0 && latestSeq.get(key) === seq && !chains.has(key)) latestSeq.delete(key);
      await reportError(interaction, error);
      return;
    }

    const isStale = () => latestSeq.get(key) !== seq;
    const previous = chains.get(key) ?? Promise.resolve();
    const current = previous
      .then(async () => {
        if (isStale()) return;
        await renderAndEdit(interaction, client, resolved.type, resolved.page, true, isStale);
      })
      .catch(async error => {
        if (isStale()) return;
        await reportError(interaction, error);
      });

    chains.set(key, current);
    await current.finally(() => {
      if (chains.get(key) === current) {
        chains.delete(key);
        if (latestSeq.get(key) === seq) latestSeq.delete(key);
      }
    });
  }

  return {
    async execute(interaction: ChatInputCommandInteraction, client: BotClient) {
      await interaction.deferReply();
      await renderAndEdit(interaction, client, LEADERBOARD_TYPE.MESSAGES, 1, false);
    },

    async handleButtonInteraction(interaction: ButtonInteraction, client: BotClient) {
      await runInteractive(interaction, client, parseLeaderboardButtonId(interaction.customId));
    },

    async handleSelectInteraction(interaction: StringSelectMenuInteraction, client: BotClient) {
      const type = parseLeaderboardSelectValue(interaction.values[0]);
      await runInteractive(interaction, client, type ? { type, page: 1 } : null);
    },
  };
}

export default {
  data: new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Affiche les classements du serveur'),
  ...createLeaderboardHandlers(),
};
