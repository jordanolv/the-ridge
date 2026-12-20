import { Events, type Interaction } from 'discord.js';
import { isRefugeActionId } from '../refuge-action-id';
import { connectedRefugeActions } from '../actions/refuge-actions.runtime';
import { refugeActionDeps } from '../services/refuge.runtime';

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(_client: unknown, interaction: Interaction) {
    if (!interaction.isButton() || !isRefugeActionId(interaction.customId)) return;
    await connectedRefugeActions().dispatch(interaction, refugeActionDeps);
  },
};
