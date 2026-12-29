import type { RefugeActionKey } from '../refuge.types';
import type { RefugeActionRegistry } from '../services/refuge-action.registry';
import { balanceAction } from './balance.action';
import { dailyAction } from './daily.action';
import { expeditionAction } from './expedition.action';
import { leaderboardAction } from './leaderboard.action';
import { profileAction } from './profile.action';
import { rolesAction } from './roles.action';
import type { RefugeActionSources } from './refuge-action.sources';
import { refugeActionHandler, type RefugeAction, type RefugeActionRunnerDeps, type RefugeButtonInteraction } from './refuge-action.runner';
import { rlLeaderboardAction, rlRankAction, rlTournamentsAction } from './rocket-league.actions';

export function refugeActionCatalog(sources: RefugeActionSources): Record<RefugeActionKey, RefugeAction> {
  return {
    profile: profileAction(sources),
    balance: balanceAction(sources),
    daily: dailyAction(sources),
    roles: rolesAction(sources),
    expedition: expeditionAction(sources),
    leaderboard: leaderboardAction(sources),
    'rl-rank': rlRankAction(sources),
    'rl-leaderboard': rlLeaderboardAction(sources),
    'rl-tournaments': rlTournamentsAction(sources),
  };
}

export function registerRefugeActions<I extends RefugeButtonInteraction>(
  registry: RefugeActionRegistry<I>,
  sources: RefugeActionSources,
  deps: RefugeActionRunnerDeps,
): void {
  for (const [key, action] of Object.entries(refugeActionCatalog(sources)) as [RefugeActionKey, RefugeAction][]) {
    registry.register(key, refugeActionHandler(action, deps));
  }
}
