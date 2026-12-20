import { Events, type Client, type Interaction } from 'discord.js';
import { peakHuntersGateway } from '../../../shared/peak-hunters';
import { ActivityExpeditionsService } from '../services/activity-expeditions.service';
import { expeditionPublications } from '../services/expedition-publication.runtime';
import { ExpeditionQuickLaunch, isExpeditionQuickLaunchId } from '../services/expedition-quick-launch';

let quickLaunch: ExpeditionQuickLaunch | null = null;

function connectedQuickLaunch(client: Client): ExpeditionQuickLaunch {
  quickLaunch ??= new ExpeditionQuickLaunch({
    draw: (userId, tier, requestId) => ActivityExpeditionsService.draw(userId, { tier, requestId, origin: 'discord' }),
    publish: expedition => expeditionPublications(client).publish(expedition),
    tierLabel: tier => peakHuntersGateway.tierMeta(tier).label,
  });
  return quickLaunch;
}

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(client: Client, interaction: Interaction) {
    if (!interaction.isButton() || !isExpeditionQuickLaunchId(interaction.customId)) return;
    await connectedQuickLaunch(client)
      .handle(interaction)
      .catch(error => console.error('[Activity] bouton d’expédition rapide :', error));
  },
};
