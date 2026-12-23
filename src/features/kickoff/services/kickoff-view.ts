import { decisiveFinal, isGrandFinalReset, placements, semifinalMatches, sourceOf, winnerOf, type KickoffEntrant, type KickoffMatch, type KickoffSlotSource } from '../bracket/bracket';
import { SWISS_ROUNDS, swissStatus } from '../bracket/swiss';
import { matchCode, matchRoundName, roundName, roundsByStage, stepNames } from '../bracket/tournament';
import { revealKey, type KickoffEditionRecord, type KickoffGameStatsRow, type KickoffViewerState } from '../kickoff.ports';
import type {
  KickoffEditionView,
  KickoffEntrantView,
  KickoffHallEntry,
  KickoffLeaderboards,
  KickoffLeaderRow,
  KickoffMatchView,
  KickoffRoundView,
  KickoffSide,
  KickoffSlotView,
  KickoffStage,
  KickoffStagesView,
  KickoffStandingView,
  KickoffStepView,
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

export function scheduleView(edition: KickoffEditionRecord): KickoffStepView[] {
  const names = stepNames(edition.format, edition.matches, edition.rounds.length);
  return edition.rounds.map(round => ({ index: round.index, name: names[round.index], resolvesAt: round.resolvesAt.toISOString(), resolved: round.resolved }));
}

function sourceLabel(source: KickoffSlotSource | null, byId: Map<string, KickoffMatch>, match: KickoffMatch): string {
  const feeder = source && byId.get(source.match);
  if (!feeder) return match.stage === 'upper' && match.round === 0 ? 'Qualifié du Swiss' : 'À déterminer';
  if (source.take === 'winner') return `Vainqueur ${matchCode(feeder)}`;
  if (source.take === 'loser') return `Perdant ${matchCode(feeder)}`;
  return 'À déterminer';
}

class EditionReader {
  readonly entrants: Map<string, KickoffEntrant>;
  readonly byId: Map<string, KickoffMatch>;

  constructor(
    readonly edition: KickoffEditionRecord,
    readonly viewer: Viewer,
  ) {
    this.entrants = new Map(edition.entrants.map(entrant => [entrant.id, entrant]));
    this.byId = new Map(edition.matches.map(match => [match.id, match]));
  }

  revealed(match: KickoffMatch | undefined): boolean {
    return Boolean(match && isRevealed(this.edition, match, this.viewer));
  }

  entrant(id: string): KickoffEntrantView {
    return entrantView(this.entrants.get(id)!, this.viewer.userId);
  }

  private feedersSeen(match: KickoffMatch): boolean {
    return match.from.every(source => {
      const feeder = source && this.byId.get(source.match);
      return !feeder?.winner || this.revealed(feeder);
    });
  }

  private slot(match: KickoffMatch, side: KickoffSide): KickoffSlotView {
    const source = sourceOf(match, side);
    const feeder = source ? this.byId.get(source.match) : undefined;
    const id = side === 'a' ? match.a : match.b;
    if (feeder?.winner && !this.revealed(feeder)) return { kind: 'hidden', from: sourceLabel(source, this.byId, match) };
    if (!id) return { kind: 'pending', from: sourceLabel(source, this.byId, match) };
    return { kind: 'entrant', entrant: this.entrant(id) };
  }

  match(match: KickoffMatch): KickoffMatchView {
    const a = this.slot(match, 'a');
    const b = this.slot(match, 'b');
    const visible = a.kind === 'entrant' && b.kind === 'entrant';
    const mine = [a, b].some(side => side.kind === 'entrant' && side.entrant.isMe);
    const base = {
      id: match.id,
      code: matchCode(match),
      stage: match.stage,
      round: match.round,
      slot: match.slot,
      bestOf: match.bestOf,
      ...(visible && match.pool ? { pool: match.pool } : {}),
      a,
      b,
      mine,
    };
    if (isGrandFinalReset(match) && !this.feedersSeen(match)) return { ...base, state: 'scheduled', watchable: false };
    if (match.skipped) return { ...base, state: 'skipped', watchable: false };
    if (!match.winner) return { ...base, state: 'scheduled', watchable: false };
    if (!this.revealed(match)) return { ...base, state: 'unseen', watchable: visible };
    return { ...base, state: 'revealed', watchable: visible, wins: match.wins ?? undefined, winner: match.winner, games: match.games };
  }

  private rounds(stage: KickoffStage): KickoffRoundView[] {
    const { edition } = this;
    const stageMatches = edition.matches.filter(match => match.stage === stage);
    const total = stage === 'swiss' ? (edition.format === 'swiss' ? SWISS_ROUNDS : 0) : (roundsByStage(edition.matches).get(stage) ?? 0);
    return Array.from({ length: total }, (_, round) => {
      const matches = stageMatches.filter(match => match.round === round);
      const views = matches.map(match => this.match(match));
      const shown = stage === 'swiss' ? views.filter(view => view.a.kind === 'entrant' || view.b.kind === 'entrant') : views;
      const step = stage === 'swiss' ? round : matches[0]?.step;
      const scheduled = step === undefined ? undefined : edition.rounds[step];
      return {
        stage,
        index: round,
        name: roundName(edition.format, stage, round, total),
        bestOf: matches[0]?.bestOf ?? edition.config.swissBestOf,
        resolvesAt: scheduled?.resolvesAt.toISOString() ?? null,
        resolved: scheduled?.resolved ?? false,
        matches: shown,
        concealed: shown.length < views.length,
      };
    });
  }

  stages(): KickoffStagesView {
    return { swiss: this.rounds('swiss'), upper: this.rounds('upper'), lower: this.rounds('lower'), final: this.rounds('final') };
  }

  standings(): KickoffStandingView[] {
    const { edition } = this;
    if (edition.format !== 'swiss' || edition.matches.length === 0) return [];
    const swiss = edition.matches.filter(match => match.stage === 'swiss' && match.winner).sort((left, right) => left.round - right.round);
    return edition.entrants
      .map(entrant => {
        const own = swiss.filter(match => match.a === entrant.id || match.b === entrant.id);
        const firstUnseen = own.findIndex(match => !this.revealed(match));
        const seen = firstUnseen < 0 ? own : own.slice(0, firstUnseen);
        const wins = seen.filter(match => winnerOf(match) === entrant.id).length;
        const record = { wins, losses: seen.length - wins };
        return { entrant: this.entrant(entrant.id), ...record, status: swissStatus(record), behind: seen.length < own.length };
      })
      .sort((left, right) => right.wins - left.wins || left.losses - right.losses || left.entrant.name.localeCompare(right.entrant.name));
  }
}

export function matchView(edition: KickoffEditionRecord, match: KickoffMatch, viewer: Viewer): KickoffMatchView {
  return new EditionReader(edition, viewer).match(match);
}

export function editionView(edition: KickoffEditionRecord, viewer: Viewer): KickoffEditionView {
  const reader = new EditionReader(edition, viewer);
  const entrants = edition.entrants.length > 0 ? edition.entrants : edition.registrations;
  return {
    id: edition.id,
    number: edition.number,
    status: edition.status,
    startsAt: edition.startsAt.toISOString(),
    format: edition.format,
    config: edition.config,
    rewards: edition.rewards,
    entrants: entrants.map(entrant => entrantView(entrant, viewer.userId)),
    schedule: scheduleView(edition),
    stages: reader.stages(),
    standings: reader.standings(),
    nextEventAt: nextEventAt(edition)?.toISOString() ?? null,
    awardsAt: edition.awardsAt?.toISOString() ?? null,
  };
}

export function allMatchViews(view: Pick<KickoffEditionView, 'stages'>): KickoffMatchView[] {
  return [...view.stages.swiss, ...view.stages.upper, ...view.stages.lower, ...view.stages.final].flatMap(round => round.matches);
}

export function matchTitle(edition: KickoffEditionRecord, match: KickoffMatch): string {
  return matchRoundName(edition.format, edition.matches, match);
}

function topRows(totals: Map<string, number>, reader: EditionReader): KickoffLeaderRow[] {
  return [...totals.entries()]
    .filter(([, value]) => value > 0)
    .sort(([leftId, left], [rightId, right]) => right - left || reader.entrants.get(leftId)!.name.localeCompare(reader.entrants.get(rightId)!.name))
    .slice(0, LEADERBOARD_SIZE)
    .map(([id, value]) => ({ entrant: reader.entrant(id), value }));
}

export function leaderboards(edition: KickoffEditionRecord, rows: readonly KickoffGameStatsRow[], viewer: Viewer): KickoffLeaderboards {
  const reader = new EditionReader(edition, viewer);
  const totals = { goals: new Map<string, number>(), demos: new Map<string, number>(), saves: new Map<string, number>() };

  for (const row of rows) {
    const match = reader.byId.get(row.matchId);
    if (!match || !reader.revealed(match)) continue;
    for (const side of ['a', 'b'] as const) {
      const id = side === 'a' ? match.a : match.b;
      if (!id) continue;
      const stats = row.stats[side];
      totals.goals.set(id, (totals.goals.get(id) ?? 0) + stats.goals);
      totals.demos.set(id, (totals.demos.get(id) ?? 0) + stats.demos);
      totals.saves.set(id, (totals.saves.get(id) ?? 0) + stats.saves);
    }
  }

  const final = decisiveFinal(edition.matches);
  const finalShown = reader.revealed(final);
  const podium = placements(edition.matches);
  const semifinalists = semifinalMatches(edition.matches)
    .filter(match => reader.revealed(match))
    .map(match => (match.winner === 'a' ? match.b : match.a))
    .filter((id): id is string => id !== null)
    .map(id => reader.entrant(id));

  return {
    scope: viewer.antiSpoiler ? 'revealed' : 'all',
    podium: {
      champion: finalShown && podium.champion ? reader.entrant(podium.champion) : null,
      finalist: finalShown && podium.finalist ? reader.entrant(podium.finalist) : null,
      semifinalists,
    },
    scorers: topRows(totals.goals, reader),
    demos: topRows(totals.demos, reader),
    saves: topRows(totals.saves, reader),
  };
}

export function finalMatches(edition: Pick<KickoffEditionRecord, 'matches'>): KickoffMatch[] {
  const final = decisiveFinal(edition.matches);
  if (!final) return [];
  const grandFinal = isGrandFinalReset(final) ? edition.matches.find(match => match.stage === 'final' && match.round === 0) : undefined;
  return grandFinal ? [grandFinal, final] : [final];
}

export function hallEntry(edition: KickoffEditionRecord, viewer: Viewer): KickoffHallEntry | null {
  const final = decisiveFinal(edition.matches);
  if (!final?.winner || !edition.finishedAt) return null;
  const reader = new EditionReader(edition, viewer);
  const hidden = !reader.revealed(final);
  const { champion, finalist } = placements(edition.matches);
  const view = (id: string | null) => (id && !hidden ? reader.entrant(id) : null);
  return {
    editionId: edition.id,
    number: edition.number,
    finishedAt: edition.finishedAt.toISOString(),
    champion: view(champion),
    finalist: view(finalist),
    hidden,
  };
}
