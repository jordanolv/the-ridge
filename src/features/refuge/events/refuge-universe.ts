import { Events, type Interaction } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { REFUGE_UNIVERSE_MENU_ID } from '../refuge-universe-id';
import { refugeConfig } from '../services/refuge.runtime';
import { refugeUniverseHandler } from '../services/refuge-universe.interaction';

const handleUniverse = refugeUniverseHandler({
  settings: async guildId => (await refugeConfig.load(guildId)).settings,
  error: message => LogService.error(message, { feature: 'refuge', title: 'Le Refuge' }),
});

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(_client: unknown, interaction: Interaction) {
    if (!interaction.isStringSelectMenu() || interaction.customId !== REFUGE_UNIVERSE_MENU_ID) return;
    await handleUniverse(interaction);
  },
};
