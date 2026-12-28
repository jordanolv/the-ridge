import { Events, type Interaction } from 'discord.js';
import { isRefugeRolesId } from '../roles/refuge-roles-id';
import { handleRefugeRolesInteraction } from '../roles/refuge-roles.runtime';

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(_client: unknown, interaction: Interaction) {
    if (!(interaction.isStringSelectMenu() || interaction.isButton()) || !isRefugeRolesId(interaction.customId)) return;
    await handleRefugeRolesInteraction({
      customId: interaction.customId,
      guildId: interaction.guildId,
      user: interaction.user,
      ownerId: interaction.message.interactionMetadata?.user.id ?? null,
      values: interaction.isStringSelectMenu() ? interaction.values : null,
      get replied() {
        return interaction.replied;
      },
      get deferred() {
        return interaction.deferred;
      },
      reply: options => interaction.reply(options),
      followUp: options => interaction.followUp(options),
      deferUpdate: () => interaction.deferUpdate(),
      editReply: options => interaction.editReply(options),
    });
  },
};
