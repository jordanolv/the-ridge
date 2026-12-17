import { LEADERBOARD_SIZE } from '../rocket-league.constants';
import { KnownRanks, PlayerSnapshot, PlaylistRank, RankRoleBinding, RankedPlaylist } from '../rl-ranks.types';
import { RANKED_PLAYLISTS, bestRank, compareRanks, isRanked, tierInfo } from './rank.rules';

export interface RankedMember {
  discordId: string;
  epicName: string;
  ranks: PlaylistRank[];
}

export interface PlaylistStanding {
  playlist: RankedPlaylist;
  rows: { discordId: string; epicName: string; rank: PlaylistRank }[];
}

export function serverStandings(members: RankedMember[], size = LEADERBOARD_SIZE): PlaylistStanding[] {
  return RANKED_PLAYLISTS.map(({ id }) => ({
    playlist: id,
    rows: members
      .flatMap((m) => m.ranks.filter((r) => r.playlist === id && isRanked(r)).map((rank) => ({ discordId: m.discordId, epicName: m.epicName, rank })))
      .sort((a, b) => compareRanks(a.rank, b.rank) || a.epicName.localeCompare(b.epicName))
      .slice(0, size),
  }));
}

export function freshestRanks(baseline: PlayerSnapshot | null, cached: KnownRanks | undefined): KnownRanks | null {
  const stored = baseline ? { takenAt: baseline.takenAt, ranks: baseline.ranks } : null;
  if (!cached) return stored;
  if (!stored) return cached;
  return cached.takenAt >= stored.takenAt ? cached : stored;
}

export function rankRoleFor(ranks: PlaylistRank[], bindings: RankRoleBinding[]): string | null {
  const best = bestRank(ranks);
  const group = best ? tierInfo(best.tier).group : null;
  return group ? bindings.find((b) => b.group === group.id)?.roleId ?? null : null;
}

export function rankRolePlan(members: RankedMember[], bindings: RankRoleBinding[]): Map<string, string[]> {
  return new Map(members.map((m) => {
    const roleId = rankRoleFor(m.ranks, bindings);
    return [m.discordId, roleId ? [roleId] : []];
  }));
}

export function roleChanges(current: string[], desired: string[], managed: string[]): { add: string[]; remove: string[] } {
  const held = current.filter((id) => managed.includes(id));
  return {
    add: desired.filter((id) => managed.includes(id) && !held.includes(id)),
    remove: held.filter((id) => !desired.includes(id)),
  };
}
