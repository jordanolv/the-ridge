import { ChatInputCommandInteraction, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { rlRankServices } from '../services/rl.runtime';
import { RlRankCommands } from '../services/rl-rank.commands';
import { isRocketLeagueEnabled } from '../../../shared/config/features';

export default {
  data: new SlashCommandBuilder()
    .setName('rl')
    .setDescription('Rocket League : ranks, classement du serveur et compte Epic')
    .addSubcommand((sub) => sub
      .setName('rank')
      .setDescription('Affiche les ranks Rocket League d\'un membre')
      .addUserOption((option) => option.setName('membre').setDescription('Le membre à afficher (toi par défaut)').setRequired(false)))
    .addSubcommand((sub) => sub
      .setName('classement')
      .setDescription('Le meilleur rank par mode parmi les membres liés'))
    .addSubcommand((sub) => sub
      .setName('lier')
      .setDescription('Lie ton compte Epic pour les ranks, le podium et les rôles')
      .addStringOption((option) => option.setName('pseudo').setDescription('Ton pseudo Epic exact').setRequired(true).setMaxLength(64)))
    .addSubcommand((sub) => sub
      .setName('delier')
      .setDescription('Retire le lien avec ton compte Epic')),

  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    if (!isRocketLeagueEnabled()) {
      await interaction.reply({ content: 'Le module Rocket League est désactivé sur ce serveur.', flags: MessageFlags.Ephemeral });
      return;
    }
    const commands = new RlRankCommands(rlRankServices());
    try {
      switch (interaction.options.getSubcommand()) {
        case 'rank': return await commands.rank(interaction);
        case 'classement': return await commands.leaderboard(interaction);
        case 'lier': return await commands.link(interaction);
        case 'delier': return await commands.unlink(interaction);
      }
    } catch (error) {
      console.error('[Rocket League] /rl en échec :', error);
      const reply = { content: '❌ Une erreur est survenue, réessaie dans un instant.', flags: MessageFlags.Ephemeral } as const;
      await (interaction.replied || interaction.deferred ? interaction.editReply({ content: reply.content, embeds: [], files: [] }) : interaction.reply(reply)).catch(() => {});
    }
  },
};
