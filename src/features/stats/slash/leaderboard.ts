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
import { canShowActivityButton } from '../../../shared/refuge/refuge-contextual-buttons';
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

type LeaderboardInteraction = ChatInputCommandInteraction | ButtonInteraction | StringSelectMenuInteraction;

function canAttachBanner(interaction: LeaderboardInteraction): boolean {
  if (!interaction.inGuild()) return true;
  if ('message' in interaction && interaction.message.flags.has(MessageFlags.Ephemeral)) return true;
  return interaction.appPermissions?.has(PermissionFlagsBits.AttachFiles) ?? false;
}

async function renderAndEdit(
  interaction: LeaderboardInteraction,
  client: BotClient,
  type: LeaderboardType,
  page: number,
  replaceAttachments: boolean,
): Promise<void> {
  const [data, showActivityButton] = await Promise.all([
    loadLeaderboardData(interaction.user, client, type, page),
    canShowActivityButton(interaction.guildId, interaction.channel?.isThread() ?? false),
  ]);
  const banner = canAttachBanner(interaction) ? optionalBanner('leaderboard') : null;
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
    if (!banner) throw error;
    await interaction.editReply(payload(renderLeaderboardCard(data, { ...options, banner: null })));
  }
}

async function rejectIfNotOwner(interaction: ButtonInteraction | StringSelectMenuInteraction): Promise<boolean> {
  const ownerId = interaction.message.interactionMetadata?.user.id;
  if (ownerId && ownerId !== interaction.user.id) {
    await interaction.reply({ content: NOT_YOUR_LEADERBOARD, flags: MessageFlags.Ephemeral });
    return true;
  }
  return false;
}

export default {
  data: new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Affiche les classements du serveur'),

  async execute(interaction: ChatInputCommandInteraction, client: BotClient) {
    await interaction.deferReply();
    await renderAndEdit(interaction, client, LEADERBOARD_TYPE.MESSAGES, 1, false);
  },

  async handleButtonInteraction(interaction: ButtonInteraction, client: BotClient) {
    const parsed = parseLeaderboardButtonId(interaction.customId);
    if (!parsed) return;
    if (await rejectIfNotOwner(interaction)) return;
    await interaction.deferUpdate();
    await renderAndEdit(interaction, client, parsed.type, parsed.page, true);
  },

  async handleSelectInteraction(interaction: StringSelectMenuInteraction, client: BotClient) {
    const type = parseLeaderboardSelectValue(interaction.values[0]);
    if (!type) return;
    if (await rejectIfNotOwner(interaction)) return;
    await interaction.deferUpdate();
    await renderAndEdit(interaction, client, type, 1, true);
  },
};
