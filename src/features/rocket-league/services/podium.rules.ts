import { BASELINE_MAX_AGE_S, PODIUM_REWARD_MAX, PODIUM_SIZE, PODIUM_WEEKLY_BUDGET } from '../rocket-league.constants';
import {
  PlayerSnapshot,
  PodiumCategory,
  PodiumCategoryResult,
  PodiumEntry,
  PodiumRewards,
  RankedPlaylist,
  RlLink,
} from '../rl-ranks.types';
import { playlistLabel } from './rank.rules';

export const PODIUM_CATEGORIES: { id: PodiumCategory; title: string; unit: string }[] = [
  { id: 'wins', title: 'Les plus actifs', unit: 'victoires' },
  { id: 'mmr', title: 'Plus grosse montée', unit: 'MMR' },
  { id: 'mvp', title: 'Meilleur taux de MVP', unit: 'MVP par victoire' },
];

const REWARD_PRIORITY: PodiumCategory[] = ['mmr', 'mvp', 'wins'];

export interface WeeklyDelta {
  discordId: string;
  epicName: string;
  wins: number | null;
  mvps: number | null;
  mmrGain: { playlist: RankedPlaylist; gain: number } | null;
}

function counterDelta(before: number | null, after: number | null): number | null {
  if (before === null || after === null || after < before) return null;
  return after - before;
}

export function baselineUsable(baseline: PlayerSnapshot | null, nowS: number): baseline is PlayerSnapshot {
  return baseline !== null && nowS - baseline.takenAt <= BASELINE_MAX_AGE_S;
}

export function weeklyDelta(link: Pick<RlLink, 'discordId' | 'epicName'>, before: PlayerSnapshot, after: PlayerSnapshot): WeeklyDelta {
  let mmrGain: WeeklyDelta['mmrGain'] = null;
  for (const rank of after.ranks) {
    const previous = before.ranks.find((r) => r.playlist === rank.playlist);
    if (!previous) continue;
    const gain = rank.mmr - previous.mmr;
    if (gain > 0 && (!mmrGain || gain > mmrGain.gain)) mmrGain = { playlist: rank.playlist, gain };
  }
  return {
    discordId: link.discordId,
    epicName: link.epicName,
    wins: counterDelta(before.wins, after.wins),
    mvps: counterDelta(before.mvps, after.mvps),
    mmrGain,
  };
}

const entry = (delta: WeeklyDelta, value: number, detail: string | null): PodiumEntry => ({
  discordId: delta.discordId, epicName: delta.epicName, value, detail, reward: 0, alreadyRewarded: false,
});

const byName = (a: WeeklyDelta, b: WeeklyDelta) => a.epicName.localeCompare(b.epicName);

export function rankCategories(deltas: WeeklyDelta[], minWins: number): PodiumCategoryResult[] {
  const wins = deltas
    .filter((d) => (d.wins ?? 0) > 0)
    .sort((a, b) => (b.wins ?? 0) - (a.wins ?? 0) || byName(a, b))
    .map((d) => entry(d, d.wins ?? 0, null));

  const mmr = deltas
    .filter((d) => d.mmrGain !== null)
    .sort((a, b) => (b.mmrGain?.gain ?? 0) - (a.mmrGain?.gain ?? 0) || byName(a, b))
    .map((d) => entry(d, d.mmrGain?.gain ?? 0, d.mmrGain ? playlistLabel(d.mmrGain.playlist) : null));

  const mvpRate = (d: WeeklyDelta) => (d.mvps ?? 0) / (d.wins ?? 1);
  const mvp = deltas
    .filter((d) => d.wins !== null && d.mvps !== null && d.wins >= Math.max(1, minWins) && d.mvps <= d.wins)
    .sort((a, b) => mvpRate(b) - mvpRate(a) || (b.wins ?? 0) - (a.wins ?? 0) || byName(a, b))
    .map((d) => entry(d, Math.round(mvpRate(d) * 100), `${d.mvps} MVP sur ${d.wins} victoires`));

  const results: Record<PodiumCategory, PodiumEntry[]> = { wins, mmr, mvp };
  return PODIUM_CATEGORIES.map(({ id }) => ({ category: id, entries: results[id].slice(0, PODIUM_SIZE) }));
}

export function allocateRewards(
  categories: PodiumCategoryResult[],
  rewards: PodiumRewards,
  alreadyRewarded: Iterable<string> = [],
  budget = PODIUM_WEEKLY_BUDGET,
): PodiumCategoryResult[] {
  let remaining = budget;
  const rewarded = new Set(alreadyRewarded);
  const result = categories.map((c) => ({
    category: c.category,
    entries: c.entries.map((e) => ({ ...e, reward: 0, alreadyRewarded: false })),
  }));
  const candidates = result.flatMap((c) => c.entries.map((e, place) => ({ entry: e, category: c.category, place, amount: rewards[c.category]?.[place] ?? 0 })))
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount
      || REWARD_PRIORITY.indexOf(a.category) - REWARD_PRIORITY.indexOf(b.category)
      || a.place - b.place);
  for (const candidate of candidates) {
    if (rewarded.has(candidate.entry.discordId)) {
      candidate.entry.alreadyRewarded = true;
      continue;
    }
    if (remaining <= 0) break;
    rewarded.add(candidate.entry.discordId);
    candidate.entry.reward = Math.min(candidate.amount, remaining);
    remaining -= candidate.entry.reward;
  }
  return result;
}

export function sanitizeRewards(input: unknown, fallback: PodiumRewards): PodiumRewards {
  const source = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const amounts = (value: unknown, defaults: number[]) => Array.from({ length: PODIUM_SIZE }, (_, i) => {
    const raw = Array.isArray(value) ? Number(value[i]) : NaN;
    const amount = Number.isFinite(raw) ? Math.round(raw) : defaults[i] ?? 0;
    return Math.min(PODIUM_REWARD_MAX, Math.max(0, amount));
  });
  return {
    wins: amounts(source.wins, fallback.wins),
    mmr: amounts(source.mmr, fallback.mmr),
    mvp: amounts(source.mvp, fallback.mvp),
  };
}

export function podiumPayouts(categories: PodiumCategoryResult[]): { discordId: string; category: PodiumCategory; amount: number }[] {
  return categories.flatMap((c) => c.entries.filter((e) => e.reward > 0).map((e) => ({ discordId: e.discordId, category: c.category, amount: e.reward })));
}
