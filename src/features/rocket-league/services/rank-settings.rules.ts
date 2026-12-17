import { DEFAULT_PODIUM_REWARDS } from '../rocket-league.constants';
import { RANK_GROUP_IDS, RankGroupId, RankRoleBinding, RlRankSettings } from '../rl-ranks.types';
import { sanitizeRewards } from './podium.rules';

const MIN_WINS_RANGE = { min: 1, max: 50 };
const SNOWFLAKE = /^\d{5,25}$/;

function rankRoles(value: unknown): RankRoleBinding[] {
  if (!Array.isArray(value)) return [];
  const bindings = new Map<RankGroupId, string>();
  for (const item of value) {
    const { group, roleId } = (item ?? {}) as { group?: unknown; roleId?: unknown };
    if (typeof group !== 'string' || !RANK_GROUP_IDS.includes(group as RankGroupId)) continue;
    if (typeof roleId !== 'string' || !SNOWFLAKE.test(roleId)) continue;
    bindings.set(group as RankGroupId, roleId);
  }
  return RANK_GROUP_IDS.filter((g) => bindings.has(g)).map((group) => ({ group, roleId: bindings.get(group) as string }));
}

export function rankSettingsPatch(body: Record<string, unknown>, current: RlRankSettings): Partial<RlRankSettings> {
  const patch: Partial<RlRankSettings> = {};
  if (typeof body.podiumEnabled === 'boolean') patch.podiumEnabled = body.podiumEnabled;
  if (typeof body.rankRolesEnabled === 'boolean') patch.rankRolesEnabled = body.rankRolesEnabled;
  if ('podiumChannelId' in body) patch.podiumChannelId = typeof body.podiumChannelId === 'string' && body.podiumChannelId ? body.podiumChannelId : null;
  if ('podiumMinWins' in body) {
    const minWins = Math.round(Number(body.podiumMinWins));
    patch.podiumMinWins = Number.isFinite(minWins) ? Math.min(MIN_WINS_RANGE.max, Math.max(MIN_WINS_RANGE.min, minWins)) : current.podiumMinWins;
  }
  if ('podiumRewards' in body) patch.podiumRewards = sanitizeRewards(body.podiumRewards, current.podiumRewards ?? DEFAULT_PODIUM_REWARDS);
  if ('rankRoles' in body) patch.rankRoles = rankRoles(body.rankRoles);
  return patch;
}
