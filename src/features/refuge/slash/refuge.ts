import { ChannelType, ChatInputCommandInteraction, InteractionContextType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import type { PanelOutcome } from '../services/refuge-panel.service';
import { describePanelError, refugeConfig, refugePanels } from '../services/refuge.runtime';

const REFUGE_PANEL_CHANNEL_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.PublicThread] as const;

const PUBLISHED: Record<PanelOutcome, string> = {
  created: 'Panneau du Refuge publié dans',
  updated: 'Panneau du Refuge mis à jour dans',
  moved: 'Panneau du Refuge déplacé dans',
};

export default {
  data: new SlashCommandBuilder()
    .setName('refuge')
    .setDescription('Panneau permanent du Refuge')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setContexts(InteractionContextType.Guild)
    .addSubcommand(sub =>
      sub
        .setName('publier')
        .setDescription('Publie le panneau, ou le met à jour en place s’il existe déjà')
        .addChannelOption(option =>
          option.setName('salon').setDescription('Par défaut : le salon réglé dans le dashboard, sinon ce salon').addChannelTypes(...REFUGE_PANEL_CHANNEL_TYPES),
        ),
    )
    .addSubcommand(sub => sub.setName('retirer').setDescription('Supprime le panneau permanent du Refuge')),

  async execute(interaction: ChatInputCommandInteraction) {
    if (!interaction.inGuild()) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { guildId } = interaction;
    const panels = refugePanels(interaction.client);
    let channelId: string | null = null;

    try {
      if (interaction.options.getSubcommand() === 'retirer') {
        const removed = await panels.removePanel(guildId);
        await interaction.editReply(removed ? 'Panneau du Refuge retiré.' : 'Aucun panneau du Refuge publié.');
        return;
      }
      const { settings } = await refugeConfig.load(guildId);
      channelId = interaction.options.getChannel('salon')?.id ?? settings.panelChannelId ?? interaction.channelId;
      if (channelId !== settings.panelChannelId) await refugeConfig.update(guildId, { panelChannelId: channelId });
      const outcome = await panels.publishOrUpdatePanel(guildId);
      await interaction.editReply(`${PUBLISHED[outcome]} <#${channelId}>.`);
    } catch (error) {
      const message = describePanelError(error, channelId);
      if (message === null) throw error;
      await interaction.editReply(message);
    }
  },
};
