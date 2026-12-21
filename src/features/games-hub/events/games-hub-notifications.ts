import { Events, MessageFlags, type ButtonInteraction, type Interaction } from 'discord.js';
import { gamesNotificationRoles } from '../../../shared/games/games-notification-roles';
import { LogService } from '../../../shared/logs/logs.service';
import { parseGamesHubButtonId, parseNotificationToggleId } from '../games-hub-ids';
import { discordNotificationMember } from '../services/games-hub-notifications.discord';
import { notificationsCard, toggleNotification } from '../services/games-hub-notifications.service';
import { LOG } from '../services/games-hub.runtime';

const FLAGS = MessageFlags.Ephemeral | MessageFlags.IsComponentsV2;

async function loadMember(interaction: ButtonInteraction) {
  if (!interaction.inGuild() || !interaction.guild) return null;
  return discordNotificationMember(await interaction.guild.members.fetch(interaction.user.id));
}

async function handle(interaction: ButtonInteraction): Promise<void> {
  const toggle = parseNotificationToggleId(interaction.customId);
  if (!toggle && parseGamesHubButtonId(interaction.customId) !== 'notifications') return;

  const [member, roles] = await Promise.all([loadMember(interaction), gamesNotificationRoles()]);
  if (!member) throw new Error('membre introuvable sur le serveur');

  if (!toggle) {
    await interaction.reply({ components: [notificationsCard(roles, member)], flags: FLAGS, allowedMentions: { parse: [] } });
    return;
  }
  const { card, error } = await toggleNotification(toggle, roles, member);
  if (error) {
    await LogService.warning(`Rôle de notification \`${toggle.game}\` non modifié pour <@${interaction.user.id}> : ${error.message}`, LOG).catch(() => {});
  }
  await interaction.update({ components: [card], allowedMentions: { parse: [] } });
}

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(_client: unknown, interaction: Interaction) {
    if (!interaction.isButton()) return;
    try {
      await handle(interaction);
    } catch (error) {
      await LogService.error(`Notifications du salon des jeux en échec : ${(error as Error).message}`, LOG).catch(() => {});
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: 'Impossible de gérer tes notifications pour le moment, réessaie dans un instant.', flags: MessageFlags.Ephemeral }).catch(() => {});
      }
    }
  },
};
