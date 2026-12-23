import type { ObservedRlRank } from '../../../shared/highlights/server-highlights.types';
import { PlaylistRank, PrimeSkillRow, RankGroupId, RankedPlaylist } from '../rl-ranks.types';

export const RANKED_PLAYLISTS: { id: RankedPlaylist; primeId: number; label: string; format: string }[] = [
  { id: 'duel', primeId: 10, label: 'Duel', format: '1v1' },
  { id: 'doubles', primeId: 11, label: 'Doubles', format: '2v2' },
  { id: 'standard', primeId: 13, label: 'Standard', format: '3v3' },
];

export interface RankGroup {
  id: RankGroupId;
  label: string;
  color: string;
  light: string;
  dark: string;
}

export const RANK_GROUPS: RankGroup[] = [
  { id: 'bronze', label: 'Bronze', color: '#c27a44', light: '#f0b583', dark: '#7a4320' },
  { id: 'silver', label: 'Argent', color: '#a9b4c2', light: '#eef2f7', dark: '#5d6876' },
  { id: 'gold', label: 'Or', color: '#e9b334', light: '#ffe8a3', dark: '#8f6410' },
  { id: 'platinum', label: 'Platine', color: '#3ccfc4', light: '#b6fff6', dark: '#11746e' },
  { id: 'diamond', label: 'Diamant', color: '#4b8ef7', light: '#bcd8ff', dark: '#1d3f9e' },
  { id: 'champion', label: 'Champion', color: '#a463f5', light: '#e2c8ff', dark: '#56219c' },
  { id: 'grand-champion', label: 'Grand Champion', color: '#e5484d', light: '#ffc2c4', dark: '#8c1b22' },
  { id: 'supersonic-legend', label: 'Supersonic Legend', color: '#f4f1ff', light: '#ffffff', dark: '#7c6cf0' },
];

export const UNRANKED_COLOR = '#8a94a3';
const ROMAN = ['I', 'II', 'III', 'IV'];
const TIERS_PER_GROUP = 3;
export const SSL_TIER = 22;

export interface TierInfo {
  group: RankGroup | null;
  step: number | null;
  label: string;
}

export function tierInfo(tier: number): TierInfo {
  if (tier === 0) return { group: null, step: null, label: 'Non classé' };
  if (tier === SSL_TIER) return { group: RANK_GROUPS[RANK_GROUPS.length - 1], step: null, label: 'Supersonic Legend' };
  if (Number.isInteger(tier) && tier > 0 && tier < SSL_TIER) {
    const group = RANK_GROUPS[Math.floor((tier - 1) / TIERS_PER_GROUP)];
    const step = ((tier - 1) % TIERS_PER_GROUP) + 1;
    return { group, step, label: `${group.label} ${ROMAN[step - 1]}` };
  }
  return { group: null, step: null, label: `Rang inconnu (${tier})` };
}

export function divisionLabel(rank: Pick<PlaylistRank, 'tier' | 'division'>): string | null {
  if (rank.tier === 0 || rank.tier === SSL_TIER) return null;
  return ROMAN[rank.division] ? `Division ${ROMAN[rank.division]}` : `Division (${rank.division})`;
}

export function rankLabel(rank: Pick<PlaylistRank, 'tier' | 'division'>): string {
  const division = divisionLabel(rank);
  return division ? `${tierInfo(rank.tier).label} · ${division.replace('Division', 'Div.')}` : tierInfo(rank.tier).label;
}

export const displayedMmr = (mu: number) => Math.round(mu * 20 + 100);

export const playlistLabel = (playlist: RankedPlaylist) => RANKED_PLAYLISTS.find((p) => p.id === playlist)?.label ?? playlist;

export function playlistRanks(rows: PrimeSkillRow[] | null | undefined): PlaylistRank[] {
  const ranks: PlaylistRank[] = [];
  for (const playlist of RANKED_PLAYLISTS) {
    const row = rows?.find((r) => r.Playlist === playlist.primeId);
    if (!row || !Number.isFinite(row.MMR)) continue;
    ranks.push({
      playlist: playlist.id,
      tier: row.Tier ?? 0,
      division: row.Division ?? 0,
      mmr: displayedMmr(row.MMR),
      matches: row.MatchesPlayed ?? 0,
      winStreak: row.WinStreak ?? 0,
    });
  }
  return ranks;
}

export const isRanked = (rank: Pick<PlaylistRank, 'tier'>) => tierInfo(rank.tier).group !== null;

export function compareRanks(a: PlaylistRank, b: PlaylistRank): number {
  const ranked = Number(isRanked(b)) - Number(isRanked(a));
  if (ranked !== 0) return ranked;
  return b.tier - a.tier || b.division - a.division || b.mmr - a.mmr;
}

export function bestRank(ranks: PlaylistRank[]): PlaylistRank | null {
  const ranked = ranks.filter(isRanked).sort(compareRanks);
  return ranked[0] ?? null;
}

export function observedRanks(ranks: PlaylistRank[]): ObservedRlRank[] {
  return ranks.filter(isRanked).map((rank) => {
    const info = tierInfo(rank.tier);
    return { playlist: rank.playlist, playlistLabel: playlistLabel(rank.playlist), tier: rank.tier, label: info.label, color: info.group?.color ?? null };
  });
}
