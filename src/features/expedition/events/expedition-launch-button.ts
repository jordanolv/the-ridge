import { Events, MessageFlags, type ButtonInteraction, type Client, type Interaction } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { isExpeditionCategory } from '../expedition.types';
import { expeditionNotice, launchExpeditionCard, type ExpeditionPrivateCard } from '../services/expedition-cards';
import { expeditionCardDeps, expeditionDepartures } from '../services/expedition.runtime';
import { EXPEDITION_LAUNCH_PREFIX } from '../services/expedition.view';

function expireLater(interaction: ButtonInteraction, card: ExpeditionPrivateCard): void {
  if (card.expiresAfterMs === null) return;
  setTimeout(() => void interaction.deleteReply().catch(() => undefined), card.expiresAfterMs).unref?.();
}

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(client: Client, interaction: Interaction) {
    if (!interaction.isButton() || !interaction.customId.startsWith(EXPEDITION_LAUNCH_PREFIX)) return;
    const category = interaction.customId.slice(EXPEDITION_LAUNCH_PREFIX.length);
    if (!interaction.guildId || !isExpeditionCategory(category)) return;

    await interaction.deferUpdate();
    try {
      const card = await launchExpeditionCard(expeditionCardDeps(), interaction.guildId, interaction.user.id, category);
      await interaction.editReply({ components: card.components, flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
      expireLater(interaction, card);
      if (card.startedRun) void expeditionDepartures(client).announce(card.startedRun);
    } catch (error) {
      await LogService.warning(`Départ en expédition de <@${interaction.user.id}> en échec : ${(error as Error).message}`, { feature: 'expedition', title: '🏔️ Expéditions' });
      await interaction
        .editReply({ components: expeditionNotice('❌ Le départ n’a pas pu être enregistré. Réessaie dans un instant.'), flags: MessageFlags.IsComponentsV2 })
        .catch(() => undefined);
    }
  },
};
