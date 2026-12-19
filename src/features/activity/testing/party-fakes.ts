import { Types } from 'mongoose';
import type { PartyEvent } from '../../party/models/party-event.model';
import type { PartyCard } from '../activity.types';
import type { PartyActionDeps } from '../services/activity-party-actions';

export const PARTY_CHANNEL = 'salon-soirees';
export const HIDDEN_CHANNEL = 'salon-cache';

export function fakeParty(overrides: { status?: PartyEvent['status']; participants?: string[]; maxSlots?: number; channelId?: string } = {}): PartyEvent {
  return {
    _id: new Types.ObjectId(),
    eventInfo: { name: 'Soirée Among Us', game: 'Among Us', dateTime: new Date('2026-12-20T20:00:00Z'), maxSlots: overrides.maxSlots ?? 4, color: '#67e8f9' },
    discord: { channelId: overrides.channelId ?? PARTY_CHANNEL },
    participants: overrides.participants ?? [],
    createdBy: 'orga',
    status: overrides.status ?? 'pending',
    attendedParticipants: [],
  };
}

/**
 * Doubles en mémoire au comportement du dépôt Mongo : chaque écriture vérifie ses conditions au moment
 * où elle s'applique, après un `await`, pour que deux appels simultanés se disputent vraiment la place.
 */
export function fakePartyActions(parties: PartyEvent[], visibleTo: (userId: string, channelId: string) => boolean = () => true) {
  const byId = new Map(parties.map(party => [party._id.toString(), party]));
  const writes: string[] = [];
  const tick = () => new Promise(resolve => setImmediate(resolve));

  const deps: PartyActionDeps = {
    async findParty(partyId) {
      await tick();
      const party = byId.get(partyId);
      return party ? { ...party, participants: [...party.participants] } : null;
    },
    async canSee(userId, channelId) {
      return visibleTo(userId, channelId);
    },
    async join(partyId, userId) {
      await tick();
      const party = byId.get(partyId);
      if (!party || party.status === 'ended' || party.participants.includes(userId) || party.participants.length >= party.eventInfo.maxSlots) return null;
      party.participants.push(userId);
      writes.push(`join:${userId}`);
      return { ...party, participants: [...party.participants] };
    },
    async leave(partyId, userId) {
      await tick();
      const party = byId.get(partyId);
      if (!party || party.status === 'ended' || !party.participants.includes(userId)) return null;
      party.participants = party.participants.filter(id => id !== userId);
      writes.push(`leave:${userId}`);
      return { ...party, participants: [...party.participants] };
    },
    async toCard(event, userId) {
      return {
        id: event._id.toString(),
        name: event.eventInfo.name,
        participants: event.participants.map(id => ({ id, name: id })),
        maxSlots: event.eventInfo.maxSlots,
        joined: event.participants.includes(userId),
      } as PartyCard;
    },
  };
  return { deps, writes };
}
