import type { RefugeActionSources } from './refuge-action.sources';
import { sharedResult, type RefugeAction } from './refuge-action.runner';

export const leaderboardAction = (sources: Pick<RefugeActionSources, 'leaderboard'>): RefugeAction => async ({ requester }) =>
  sharedResult(await sources.leaderboard(requester), 'activityChannelId', `🏆 <@${requester.user.id}> consulte le classement du serveur`);
