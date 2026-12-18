import { Events, type Interaction } from 'discord.js';
import { isLaunchButtonId } from '../activity-views';
import { handleActivityLaunchButton } from '../services/activity-launch';
import { activityLaunchDeps } from '../services/activity-launch.runtime';

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(_client: unknown, interaction: Interaction) {
    if (!interaction.isButton() || !isLaunchButtonId(interaction.customId)) return;
    await handleActivityLaunchButton(interaction, activityLaunchDeps);
  },
};
