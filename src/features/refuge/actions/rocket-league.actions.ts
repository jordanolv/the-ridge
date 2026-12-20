import { textCard } from '../services/refuge-card';
import type { RefugeActionSources, RlCards } from './refuge-action.sources';
import { sharedResult, type RefugeAction, type RefugeActionResult } from './refuge-action.runner';
import { isRocketLeagueEnabled } from '../../../shared/config/features';

export const RL_DISABLED_MESSAGE = 'Le module Rocket League est désactivé sur ce serveur.';

export const RL_NOT_LINKED_MESSAGE = '🔗 Tu n’as pas encore lié ton compte Epic : lance `/rl lier pseudo:<ton pseudo Epic>`, puis reclique sur 🚗 Mon rank.';

function rlResult(result: RlCards, headline: string): RefugeActionResult {
  if (result.status === 'not-linked') return { reply: textCard(RL_NOT_LINKED_MESSAGE) };
  if (result.status === 'unavailable') return { reply: textCard(result.message) };
  return sharedResult(result, 'rocketLeagueChannelId', headline);
}

export const rlRankAction = (sources: Pick<RefugeActionSources, 'rlRank'>): RefugeAction => async ({ requester }) => {
  if (!isRocketLeagueEnabled()) return { reply: textCard(RL_DISABLED_MESSAGE) };
  return rlResult(await sources.rlRank(requester), `🚗 <@${requester.user.id}> partage ses ranks Rocket League`);
};

export const rlLeaderboardAction = (sources: Pick<RefugeActionSources, 'rlLeaderboard'>): RefugeAction => async ({ requester }) => {
  if (!isRocketLeagueEnabled()) return { reply: textCard(RL_DISABLED_MESSAGE) };
  return rlResult(await sources.rlLeaderboard(requester), `📊 <@${requester.user.id}> consulte le classement Rocket League du serveur`);
};

export const rlTournamentsAction = (sources: Pick<RefugeActionSources, 'rlTournaments'>): RefugeAction => async ({ requester }) => {
  if (!isRocketLeagueEnabled()) return { reply: textCard(RL_DISABLED_MESSAGE) };
  const card = await sources.rlTournaments(requester);
  return { reply: card, echo: { target: 'rocketLeagueChannelId', headline: `🏅 <@${requester.user.id}> regarde les prochains tournois Rocket League`, card } };
};
