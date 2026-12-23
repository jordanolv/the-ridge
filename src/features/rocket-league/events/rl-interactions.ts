import { Events, Interaction } from 'discord.js';
import { rlServices } from '../services/rl.runtime';
import { runRlButton } from '../services/rl-buttons';

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(_client: unknown, interaction: Interaction) {
    if (interaction.isButton()) await runRlButton(interaction, rlServices);
  },
};
