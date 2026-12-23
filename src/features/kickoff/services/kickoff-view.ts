import { feederOf, placements, type KickoffEntrant, type KickoffMatch } from '../bracket/bracket';
import { revealKey, type KickoffEditionRecord, type KickoffGameStatsRow, type KickoffViewerState } from '../kickoff.ports';
import { bestOfFor, roundCount, roundName } from '../kickoff.rules';
import type {
  KickoffEditionView,
  KickoffEntrantView,
  KickoffHallEntry,
  KickoffLeaderboards,
  KickoffLeaderRow,
  KickoffMatchView,
  KickoffSlotView,
  KickoffSide,
} from '../kickoff.types';

export interface Viewer extends KickoffViewerState {
  userId: string;
}

const LEADERBOARD_SIZE = 5;

export function entrantView(entrant: KickoffEntrant, userId: string): KickoffEntrantView {
  return { id: entrant.id, name: entrant.name, isBot: entrant.isBot, isMe: entrant.id === userId, stats: entrant.stats, car: entrant.car };
}

export function isRevealed(edition: Pick<KickoffEditionRecord, 'id'>, match: KickoffMatch, viewer: Viewer): boolean {
  return Boolean(match.winner) && (!viewer.antiSpoiler || viewer.revealed.has(revealKey(edition.id, match.id)));
}

export function nextEventAt(edition: KickoffEditionRecord): Date | null {
  if (edition.status === 'registration') return edition.startsAt;
  if (edition.status === 'running') return edition.rounds.find(round => !round.resolved)?.resolvesAt ?? edition.awardsAt;
  if (edition.status === 'awards') return edition.awardsAt;
  return null;
}

export function matchView(edition: KickoffEditionRecord, match: KickoffMatch, viewer: Viewer): KickoffMatchView {
  const entrants = new Map(edition.entrants.map(entrant => [entrant.id, entrant]));
  const byId = new Map(edition.matches.map(other => [other.id, other]));

  const slot = (side: KickoffSide): KickoffSlotView => {
    const id = side === 'a' ? match.a : match.b;
    const feeder = feederOf(match, side);
    if (!id) return { kind: 'pending', from: feeder ?? '' };
    if (feeder && !isRevealed(edition, byId.get(feeder)!, viewer)) return { kind: 'hidden', from: feeder };
    return { kind: 'entrant', entrant: entrantView(entrants.get(id)!, viewer.userId) };
  };

  const a = slot('a');
  const b = slot('b');
  const visible = a.kind === 'entrant' && b.kind === 'entrant';
  const mine = [a, b].some(side => side.kind === 'entrant' && side.entrant.isMe);
  const base = { id: match.id, round: match.round, slot: match.slot, bestOf: match.bestOf, a, b, mine };

  if (!match.winner) return { ...base, state: 'scheduled', watchable: false };
  if (!isRevealed(edition, match, viewer)) return { ...base, state: 'unseen', watchable: visible };
  return { ...base, state: 'revealed', watchable: visible, wins: match.wins ?? undefined, winner: match.winner, games: match.games };
}

export function editionView(edition: KickoffEditionRecord, viewer: Viewer): KickoffEditionView {
  const total = roundCount(edition.bracketSize);
  const entrants = edition.entrants.length > 0 ? edition.entrants : edition.registrations;
  return {
    id: edition.id,
    number: edition.number,
    status: edition.status,
    startsAt: edition.startsAt.toISOString(),
    roundHour: edition.roundHour,
    bracketSize: edition.bracketSize,
    rewards: edition.rewards,
    entrants: entrants.map(entrant => entrantView(entrant, viewer.userId)),
    rounds: edition.rounds.map(round => ({
      index: round.index,
      name: roundName(round.index, total),
      bestOf: bestOfFor(round.index, total),
      resolvesAt: round.resolvesAt.toISOString(),
      resolved: round.resolved,
      matches: edition.matches.filter(match => match.round === round.index).map(match => matchView(edition, match, viewer)),
    })),
    nextEventAt: nextEventAt(edition)?.toISOString() ?? null,
    awardsAt: edition.awardsAt?.toISOString() ?? null,
  };
}

function topRows(totals: Map<string, number>, entrants: Map<string, KickoffEntrant>, userId: string): KickoffLeaderRow[] {
  return [...totals.entries()]
    .filter(([, value]) => value > 0)
    .sort(([leftId, left], [rightId, right]) => right - left || entrants.get(leftId)!.name.localeCompare(entrants.get(rightId)!.name))
    .slice(0, LEADERBOARD_SIZE)
    .map(([id, value]) => ({ entrant: entrantView(entrants.get(id)!, userId), value }));
}

export function leaderboards(edition: KickoffEditionRecord, rows: readonly KickoffGameStatsRow[], viewer: Viewer): KickoffLeaderboards {
  const entrants = new Map(edition.entrants.map(entrant => [entrant.id, entrant]));
  const matches = new Map(edition.matches.map(match => [match.id, match]));
  const visible = (match: KickoffMatch | undefined): match is KickoffMatch => Boolean(match && isRevealed(edition, match, viewer));
  const totals = { goals: new Map<string, number>(), demos: new Map<string, number>(), saves: new Map<string, number>() };

  for (const row of rows) {
    const match = matches.get(row.matchId);
    if (!visible(match)) continue;
    for (const side of ['a', 'b'] as const) {
      const id = side === 'a' ? match.a : match.b;
      if (!id) continue;
      const stats = row.stats[side];
      totals.goals.set(id, (totals.goals.get(id) ?? 0) + stats.goals);
      totals.demos.set(id, (totals.demos.get(id) ?? 0) + stats.demos);
      totals.saves.set(id, (totals.saves.get(id) ?? 0) + stats.saves);
    }
  }

  const total = roundCount(edition.bracketSize);
  const final = finalOf(edition);
  const semis = edition.matches.filter(match => match.round === total - 2 && visible(match));
  const podium = placements([...(final && visible(final) ? [final] : []), ...semis]);
  const finalShown = Boolean(final && visible(final));
  const view = (id: string | null) => (id ? entrantView(entrants.get(id)!, viewer.userId) : null);
  const semifinalists = semis
    .map(match => (match.winner === 'a' ? match.b : match.a))
    .filter((id): id is string => id !== null)
    .map(id => entrantView(entrants.get(id)!, viewer.userId));

  return {
    scope: viewer.antiSpoiler ? 'revealed' : 'all',
    podium: {
      champion: finalShown ? view(podium.champion) : null,
      finalist: finalShown ? view(podium.finalist) : null,
      semifinalists,
    },
    scorers: topRows(totals.goals, entrants, viewer.userId),
    demos: topRows(totals.demos, entrants, viewer.userId),
    saves: topRows(totals.saves, entrants, viewer.userId),
  };
}

export function finalOf(edition: Pick<KickoffEditionRecord, 'matches' | 'bracketSize'>): KickoffMatch | undefined {
  return edition.matches.find(match => match.round === roundCount(edition.bracketSize) - 1);
}

export function hallEntry(edition: KickoffEditionRecord, viewer: Viewer): KickoffHallEntry | null {
  const final = finalOf(edition);
  if (!final?.winner || !edition.finishedAt) return null;
  const hidden = !isRevealed(edition, final, viewer);
  const entrants = new Map(edition.entrants.map(entrant => [entrant.id, entrant]));
  const { champion, finalist } = placements([final]);
  const view = (id: string | null) => (id && !hidden ? entrantView(entrants.get(id)!, viewer.userId) : null);
  return {
    editionId: edition.id,
    number: edition.number,
    finishedAt: edition.finishedAt.toISOString(),
    champion: view(champion),
    finalist: view(finalist),
    hidden,
  };
}
