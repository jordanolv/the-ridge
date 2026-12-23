import { Events, MessageFlags, type Interaction } from 'discord.js';
import { gamesHubSources } from '../../../shared/games/games-hub-sources';
import { LogService } from '../../../shared/logs/logs.service';
import { parseGamesHubButtonId } from '../games-hub-ids';
import { gamesHubReply } from '../services/games-hub-buttons.service';
import { LOG } from '../services/games-hub.runtime';

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(_client: unknown, interaction: Interaction) {
    if (!interaction.isButton()) return;
    const button = parseGamesHubButtonId(interaction.customId);
    if (!button || button === 'notifications') return;
    try {
      const card = await gamesHubReply(button, gamesHubSources(interaction.client));
      await interaction.reply({ components: [card], flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
    } catch (error) {
      await LogService.error(`Bouton \`${button}\` du salon des jeux en échec : ${(error as Error).message}`, LOG).catch(() => {});
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: 'Impossible d’afficher ça pour le moment, réessaie dans un instant.', flags: MessageFlags.Ephemeral }).catch(() => {});
      }
    }
  },
};
