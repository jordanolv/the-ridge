import { textCard } from '../services/refuge-card';
import type { RefugeActionSources } from './refuge-action.sources';
import type { RefugeAction } from './refuge-action.runner';

export const rolesAction = (sources: Pick<RefugeActionSources, 'roles'>): RefugeAction => async ({ requester }) => {
  const outcome = await sources.roles(requester);
  if (outcome.status === 'refused') return { reply: textCard(outcome.message) };
  return { reply: { components: [outcome.card], componentsV2: true } };
};
