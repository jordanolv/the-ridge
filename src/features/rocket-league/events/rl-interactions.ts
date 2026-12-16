import { Events, Interaction, MessageFlags } from 'discord.js';
import { rlServices } from '../services/rl.runtime';
import { rlButtonHandler } from '../services/rl-buttons';
import { isSilentDiscordError } from '../../../shared/utils/discord-errors';

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(_client: unknown, interaction: Interaction) {
    if (!interaction.isButton()) return;
    const handler = rlButtonHandler(interaction.customId);
    if (!handler) return;
    try {
      await handler(interaction, rlServices());
    } catch (error) {
      if (isSilentDiscordError(error)) return;
      console.error('[Rocket League] Bouton en échec :', error);
      const reply = { content: 'Une erreur est survenue, réessaie dans un instant.', flags: MessageFlags.Ephemeral } as const;
      await (interaction.replied || interaction.deferred ? interaction.followUp(reply) : interaction.reply(reply)).catch(() => {});
    }
  },
};
