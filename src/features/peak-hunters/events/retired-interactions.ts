import { Events, type Interaction } from 'discord.js';
import { isRetiredPeakHuntersId, replyPeakHuntersRetired } from '../services/retired-reply';

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(_client: unknown, interaction: Interaction) {
    if (!interaction.isMessageComponent() && !interaction.isModalSubmit()) return;
    if (!isRetiredPeakHuntersId(interaction.customId)) return;
    await replyPeakHuntersRetired(interaction);
  },
};
