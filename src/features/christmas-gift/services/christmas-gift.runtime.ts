import { MessageFlags, type Client } from 'discord.js';
import { discordPanelMessages } from '../../../shared/discord/panel-messages';
import { ensurePlayerAccount, mintToPlayer } from '../../../shared/economy/wallet';
import { LogService } from '../../../shared/logs/logs.service';
import { peakHuntersGateway } from '../../../shared/peak-hunters';
import { loadRefugeGiftChannels } from '../../../shared/refuge/refuge-gift-channels';
import type { ChristmasGiftClaim } from '../christmas-gift.types';
import { ChristmasGiftClaimRepository, ChristmasGiftMessageRepository } from '../repositories/christmas-gift.repository';
import { ChristmasGiftClaimService } from './christmas-gift-claim.service';
import { ChristmasGiftMessageService } from './christmas-gift-message.service';
import { christmasGiftAnnouncement, christmasGiftMessage } from './christmas-gift.views';

export const CHRISTMAS_GIFT_LOG = { feature: 'christmas-gift', title: '🎄 Cadeau de Noël' };

export class ChristmasGiftAnnouncementChannelError extends Error {}

async function announceInActivityChannel(client: Client, claim: ChristmasGiftClaim): Promise<void> {
  const { refugeChannelId, activityChannelId } = await loadRefugeGiftChannels(claim.guildId);
  if (!activityChannelId) throw new ChristmasGiftAnnouncementChannelError('aucun salon d’activité distinct du Refuge n’est réglé');
  const channel = await client.channels.fetch(activityChannelId);
  if (!channel || channel.isDMBased()) throw new ChristmasGiftAnnouncementChannelError(`le salon ${activityChannelId} n’accepte pas de messages`);
  if (channel.isThread() && channel.archived) await channel.setArchived(false);
  if (!channel.isSendable()) throw new ChristmasGiftAnnouncementChannelError(`le salon ${activityChannelId} n’accepte pas de messages`);
  await channel.send({
    components: [christmasGiftAnnouncement(claim, refugeChannelId)],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });
}

let claims: ChristmasGiftClaimService | null = null;

export function christmasGiftClaims(client: Client): ChristmasGiftClaimService {
  claims ??= new ChristmasGiftClaimService({
    claims: ChristmasGiftClaimRepository,
    grants: {
      ensureAccount: ensurePlayerAccount,
      money: mintToPlayer,
      packs: (userId, tier, quantity) => peakHuntersGateway.giftPacks(userId, tier, quantity),
      tickets: (userId, tier, quantity) => peakHuntersGateway.giftExpeditionTickets(userId, tier, quantity),
    },
    announce: claim => announceInActivityChannel(client, claim),
    onAnnounceError: (error, claim) =>
      LogService.warning(`Annonce du cadeau de Noël de <@${claim.userId}> non publiée : ${(error as Error).message}`, CHRISTMAS_GIFT_LOG),
  });
  return claims;
}

let messages: ChristmasGiftMessageService | null = null;

export function christmasGiftMessages(client: Client): ChristmasGiftMessageService {
  const gifts = christmasGiftClaims(client);
  messages ??= new ChristmasGiftMessageService({
    store: ChristmasGiftMessageRepository,
    messages: discordPanelMessages(client),
    refugeChannelId: async guildId => (await loadRefugeGiftChannels(guildId)).refugeChannelId,
    data: async guildId => {
      const window = gifts.window();
      return { window, openings: window.phase === 'ended' ? await gifts.openings(guildId, window.year) : 0 };
    },
    render: christmasGiftMessage,
  });
  return messages;
}

export async function refreshChristmasGiftMessages(client: Client): Promise<void> {
  for (const { guildId, error } of await christmasGiftMessages(client).refreshAll()) {
    await LogService.warning(`Message du cadeau de Noël non actualisé sur le serveur ${guildId} : ${(error as Error).message}`, CHRISTMAS_GIFT_LOG);
  }
}
