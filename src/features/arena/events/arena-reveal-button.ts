import { Events, MessageFlags, type Interaction } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { parseRevealButtonId } from '../services/arena-matchday.views';
import { ARENA_LOG, arenaReveals } from '../services/arena.runtime';

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(_client: unknown, interaction: Interaction) {
    if (!interaction.isButton()) return;
    const target = parseRevealButtonId(interaction.customId);
    if (!target) return;
    try {
      const card = await arenaReveals().reveal(target.editionId, target.matchId);
      await interaction.reply({ components: [card], flags: MessageFlags.Ephemeral | MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
    } catch (error) {
      await LogService.error(`Révélation du match ${target.matchId} en échec : ${(error as Error).message}`, ARENA_LOG).catch(() => {});
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: 'Impossible d’afficher ce résultat pour le moment, réessaie dans un instant.', flags: MessageFlags.Ephemeral }).catch(() => {});
      }
    }
  },
};
