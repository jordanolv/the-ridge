import type { PartyEvent } from '../../party/models/party-event.model';
import type { PartyCard } from '../activity.types';
import type { PartyActionResult } from '../profile.types';

export type PartyAction = 'join' | 'leave';

export interface PartyActionDeps {
  findParty: (partyId: string) => Promise<PartyEvent | null>;
  /** Le membre est sur le serveur et voit le salon des soirées, comme pour réagir à l'annonce. */
  canSee: (userId: string, channelId: string) => Promise<boolean>;
  join: (partyId: string, userId: string) => Promise<PartyEvent | null>;
  leave: (partyId: string, userId: string) => Promise<PartyEvent | null>;
  toCard: (event: PartyEvent, userId: string) => Promise<PartyCard>;
}

export const isPartyAction = (value: unknown): value is PartyAction => value === 'join' || value === 'leave';

async function whyUnchanged(action: PartyAction, partyId: string, userId: string, deps: PartyActionDeps): Promise<PartyActionResult> {
  const party = await deps.findParty(partyId);
  if (!party) return { ok: false, reason: 'not-found' };
  if (party.status === 'ended') return { ok: false, reason: 'ended' };
  if (action === 'leave') return { ok: false, reason: 'not-joined' };
  return { ok: false, reason: party.participants.includes(userId) ? 'already-joined' : 'full' };
}

export async function changeParticipation(action: PartyAction, partyId: string, userId: string, deps: PartyActionDeps): Promise<PartyActionResult> {
  const party = await deps.findParty(partyId);
  if (!party) return { ok: false, reason: 'not-found' };
  if (!(await deps.canSee(userId, party.discord.channelId))) return { ok: false, reason: 'forbidden' };
  if (party.status === 'ended') return { ok: false, reason: 'ended' };

  const updated = await deps[action](partyId, userId);
  if (!updated) return whyUnchanged(action, partyId, userId, deps);
  return { ok: true, party: await deps.toCard(updated, userId) };
}
