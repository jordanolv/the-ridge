import type { ArenaMatch, Standing, Tiebreak } from './format.types';

export function isPlayed(match: ArenaMatch): boolean {
  return Boolean(match.winner && match.a && (match.b || match.bye));
}

export function standingsOf(ids: readonly string[], matches: readonly ArenaMatch[], counted: (match: ArenaMatch) => boolean = () => true): Standing[] {
  const standings = new Map(
    ids.map((id, seed): [string, Standing] => [id, { id, seed, played: 0, wins: 0, losses: 0, gamesWon: 0, gamesLost: 0, byes: 0, opponents: new Set(), lastMatch: null }]),
  );
  const played = matches.filter(match => isPlayed(match) && counted(match)).sort((left, right) => left.round - right.round);
  for (const match of played) {
    if (match.bye) {
      const standing = standings.get(match.a!);
      if (!standing) continue;
      standing.wins += 1;
      standing.byes += 1;
      standing.lastMatch = match.id;
      continue;
    }
    const [gamesA, gamesB] = match.wins ?? [0, 0];
    const sides = [
      { standing: standings.get(match.a!), opponent: match.b!, won: match.winner === 'a', scored: gamesA, conceded: gamesB },
      { standing: standings.get(match.b!), opponent: match.a!, won: match.winner === 'b', scored: gamesB, conceded: gamesA },
    ];
    for (const { standing, opponent, won, scored, conceded } of sides) {
      if (!standing) continue;
      standing.played += 1;
      if (won) standing.wins += 1;
      else standing.losses += 1;
      standing.gamesWon += scored;
      standing.gamesLost += conceded;
      standing.opponents.add(opponent);
      standing.lastMatch = match.id;
    }
  }
  return [...standings.values()];
}

interface RankingContext {
  all: Map<string, Standing>;
  matches: readonly ArenaMatch[];
}

type Criterion = (subset: readonly Standing[], context: RankingContext) => (standing: Standing) => number;

const headToHead: Criterion = (subset, { matches }) => {
  const members = new Set(subset.map(standing => standing.id));
  const wins = new Map<string, number>();
  for (const match of matches) {
    if (!isPlayed(match) || match.bye || !members.has(match.a!) || !members.has(match.b!)) continue;
    const winner = match.winner === 'a' ? match.a! : match.b!;
    wins.set(winner, (wins.get(winner) ?? 0) + 1);
  }
  return standing => wins.get(standing.id) ?? 0;
};

const TIEBREAK_CRITERIA: Record<Tiebreak, Criterion> = {
  'game-diff': () => standing => standing.gamesWon - standing.gamesLost,
  'games-won': () => standing => standing.gamesWon,
  'head-to-head': headToHead,
  buchholz:
    (_subset, { all }) =>
    standing =>
      [...standing.opponents].reduce((sum, opponent) => sum + (all.get(opponent)?.wins ?? 0), 0),
};

const byWins: Criterion = () => standing => standing.wins;
const byLosses: Criterion = () => standing => -standing.losses;

function partition(subset: readonly Standing[], criteria: readonly Criterion[], context: RankingContext): Standing[] {
  if (subset.length <= 1) return [...subset];
  if (criteria.length === 0) return [...subset].sort((left, right) => left.seed - right.seed);
  const [first, ...rest] = criteria;
  const value = first(subset, context);
  const groups = new Map<number, Standing[]>();
  for (const standing of subset) {
    const key = value(standing);
    groups.set(key, [...(groups.get(key) ?? []), standing]);
  }
  return [...groups.entries()].sort(([left], [right]) => right - left).flatMap(([, group]) => partition(group, rest, context));
}

export function rankStandings(standings: readonly Standing[], tiebreaks: readonly Tiebreak[], matches: readonly ArenaMatch[] = [], context: readonly Standing[] = standings): Standing[] {
  const all = new Map(context.map(standing => [standing.id, standing]));
  return partition(standings, [byWins, byLosses, ...tiebreaks.map(tiebreak => TIEBREAK_CRITERIA[tiebreak])], { all, matches });
}
