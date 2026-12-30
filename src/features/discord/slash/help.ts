import { SlashCommandBuilder, ChatInputCommandInteraction, MessageFlags, PermissionFlagsBits, type StringSelectMenuInteraction } from 'discord.js';
import { BotClient } from '../../../bot/client';
import { getBranding } from '../../../shared/config/branding';
import { isRocketLeagueEnabled } from '../../../shared/config/features';
import { refugePanelChannelId } from '../../../shared/refuge/refuge-panel-channel';
import { helpCard, type HelpContext } from '../services/help.view';

type HelpInteraction = ChatInputCommandInteraction | StringSelectMenuInteraction;

async function helpContext(interaction: HelpInteraction): Promise<HelpContext> {
  const branding = getBranding();
  return {
    brandName: branding.brandName,
    currencyName: branding.currencyName,
    rocketLeagueEnabled: isRocketLeagueEnabled(),
    isAdmin: interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ?? false,
    guildId: interaction.guildId,
    refugeChannelId: await refugePanelChannelId(interaction.guildId),
  };
}

export default {
  data: new SlashCommandBuilder()
    .setName('help')
    .setDescription('Le guide des commandes et du Refuge'),

  async execute(interaction: ChatInputCommandInteraction, _client: BotClient) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await interaction.editReply({ components: [helpCard(await helpContext(interaction))], flags: MessageFlags.IsComponentsV2 });
  },

  async handleSelect(interaction: StringSelectMenuInteraction, _client: BotClient) {
    await interaction.deferUpdate();
    await interaction.editReply({ components: [helpCard(await helpContext(interaction), interaction.values[0] ?? null)] });
  },
};
