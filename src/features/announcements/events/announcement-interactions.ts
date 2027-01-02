import { Events, MessageFlags, type ButtonInteraction, type Interaction, type ModalSubmitInteraction } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { isSilentDiscordError } from '../../../shared/utils/discord-errors';
import { handleAnnouncementBatchButton } from '../services/announcement-batch';
import { ANNOUNCEMENT_ID_PREFIX, parseAnnouncementCustomId } from '../services/announcement-message';
import { handleAnnouncementButton, submitAnnouncementModal } from '../services/announcement-flow';
import { announcementDeps } from '../services/announcement.runtime';

async function reportFailure(interaction: ButtonInteraction | ModalSubmitInteraction, error: unknown): Promise<void> {
  if (isSilentDiscordError(error)) return;
  await LogService.warning(`Annonce : interaction ${interaction.customId} en échec : ${(error as Error).message}`, { feature: 'announcements', title: 'Annonces' }).catch(() => {});
  const message = { content: '⚠️ Oups, l’annonce n’a pas pu être traitée. Réessaie dans un instant.', flags: MessageFlags.Ephemeral as const };
  await (interaction.replied || interaction.deferred ? interaction.followUp(message) : interaction.reply(message)).catch(() => {});
}

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(_client: unknown, interaction: Interaction) {
    if (!(interaction.isButton() || interaction.isModalSubmit()) || !interaction.customId.startsWith(ANNOUNCEMENT_ID_PREFIX)) return;
    try {
      const deps = announcementDeps(interaction.client);
      const batchAction = parseAnnouncementCustomId(interaction.customId)?.action.endsWith('-batch');
      if (interaction.isButton()) await (batchAction ? handleAnnouncementBatchButton : handleAnnouncementButton)(interaction, deps);
      else await submitAnnouncementModal(interaction, deps);
    } catch (error) {
      await reportFailure(interaction, error);
    }
  },
};
