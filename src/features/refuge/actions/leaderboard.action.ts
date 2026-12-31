import type { RefugeActionSources } from './refuge-action.sources';
import { sharedResult, type RefugeAction } from './refuge-action.runner';

export const leaderboardAction = (sources: Pick<RefugeActionSources, 'leaderboard'>): RefugeAction => async ({ requester, settings }) =>
  sharedResult(await sources.leaderboard(requester, settings), 'activityChannelId', `🏆 <@${requester.user.id}> consulte le classement du serveur`);
