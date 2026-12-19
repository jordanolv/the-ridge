import type { BotClient } from '../../../bot/client';
import { getGuildId } from '../../../shared/guild';
import { PartyService } from '../../party/services/party.service';
import { activityContextDeps } from './activity-context.runtime';
import type { PartyActionDeps } from './activity-party-actions';
import { ActivityPartiesService } from './activity-parties.service';

export function partyActionDeps(client: BotClient): PartyActionDeps {
  const { canAccess } = activityContextDeps(client);
  return {
    findParty: partyId => PartyService.getEventById(partyId),
    canSee: (userId, channelId) => canAccess(userId, { guildId: getGuildId(), channelId }),
    join: (partyId, userId) => PartyService.join(client, partyId, userId),
    leave: (partyId, userId) => PartyService.leave(client, partyId, userId, { withdrawReaction: true }),
    toCard: (event, userId) => ActivityPartiesService.card(event, userId),
  };
}
