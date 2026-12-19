import { textCard } from '../services/refuge-card';
import type { RefugeActionSources } from './refuge-action.sources';
import { sharedResult, type RefugeAction } from './refuge-action.runner';

export const NO_PROFILE_MESSAGE = '❌ Ton profil n’existe pas encore : écris un premier message sur le serveur et réessaie.';

export const profileAction = (sources: Pick<RefugeActionSources, 'profile'>): RefugeAction => async ({ requester }) => {
  const cards = await sources.profile(requester);
  if (!cards) return { reply: textCard(NO_PROFILE_MESSAGE) };
  return sharedResult(cards, 'activityChannelId', `👤 <@${requester.user.id}> présente son profil`);
};
