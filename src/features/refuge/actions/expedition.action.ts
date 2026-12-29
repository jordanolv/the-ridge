import type { RefugeActionSources } from './refuge-action.sources';
import type { RefugeAction } from './refuge-action.runner';

export const expeditionAction = (sources: Pick<RefugeActionSources, 'expedition'>): RefugeAction => async ({ requester }) => {
  const { card, expiresAfterMs } = await sources.expedition(requester);
  return expiresAfterMs === null ? { reply: card } : { reply: card, expiresAfterMs };
};
