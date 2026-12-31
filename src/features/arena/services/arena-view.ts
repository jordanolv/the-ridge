import { revealKey, type ArenaEditionRecord, type ArenaGameStatsRow, type ArenaViewerState } from '../arena.ports';
import type {
  ArenaEditionView,
  ArenaEntrantView,
  ArenaHallEntry,
  ArenaLeaderboard,
  ArenaLeaderboards,
  ArenaMatchView,
  ArenaPhaseView,
  ArenaRoundView,
  ArenaSectionView,
  ArenaSlotView,
  ArenaStandingView,
  ArenaStepView,
  ArenaTableView,
  Side,
  StandingStatus,
} from '../arena.types';
import type { ArenaDiscipline, ArenaEntrant } from '../discipline';
import { decisiveFinal, isGrandFinalReset, loserId } from '../formats/elimination';
import { describeFormat, describePhase, PHASE_LABELS, TIEBREAK_LABELS } from '../formats/format.rules';
import type { ArenaMatch, PhaseConfig, SlotSource, Stage, Standing } from '../formats/format.types';
import { rankStandings, standingsOf } from '../formats/ranking';
import { groupLabel, groupMembers, isElimination, isPhaseComplete, isPhaseStarted, phaseMatches, planFormat, rankedPhase, roundName, roundsByStage, type PhasePlan, type TournamentState } from '../formats/phases';
import { roundRobinRounds } from '../formats/round-robin';
import { qualifiesByRecord, swissRoundCount, swissStatus } from '../formats/swiss';
import { decidingMatches, matchCode, matchRoundName, phaseEntrants, placements, podiumMatches } from '../formats/tournament';

export interface Viewer extends ArenaViewerState {
  userId: string;
}

const LEADERBOARD_SIZE = 5;

export function tournamentOf(edition: Pick<ArenaEditionRecord, 'format' | 'entrants' | 'matches'>): TournamentState {
  return { format: edition.format, entrants: edition.entrants.map(entrant => entrant.id), matches: edition.matches };
}

export function entrantView<Profile>(entrant: ArenaEntrant<Profile>, userId: string): ArenaEntrantView<Profile> {
  return { id: entrant.id, name: entrant.name, isBot: entrant.isBot, isMe: entrant.id === userId, profile: entrant.profile };
}

export function isRevealed(edition: Pick<ArenaEditionRecord, 'id'>, match: ArenaMatch, viewer: Viewer): boolean {
  if (match.bye) return true;
  return Boolean(match.winner) && (!viewer.antiSpoiler || viewer.revealed.has(revealKey(edition.id, match.id)));
}

export function nextEventAt(edition: ArenaEditionRecord): Date | null {
  if (edition.status === 'registration') return edition.startsAt;
  if (edition.status === 'running') return edition.rounds.find(round => !round.resolved)?.resolvesAt ?? edition.awardsAt;
  if (edition.status === 'awards') return edition.awardsAt;
  return null;
}

export function plannedStepNames(edition: Pick<ArenaEditionRecord, 'format' | 'size'>): string[] {
  return planFormat(edition.format, edition.size).flatMap(plan => plan.stepNames);
}

export function scheduleView(edition: ArenaEditionRecord): ArenaStepView[] {
  const names = plannedStepNames(edition);
  return edition.rounds.map(round => ({ index: round.index, name: names[round.index] ?? `Passage ${round.index + 1}`, resolvesAt: round.resolvesAt.toISOString(), resolved: round.resolved }));
}

const QUALIFIED_FROM: Record<PhaseConfig['kind'], string> = {
  swiss: 'Qualifié du Swiss',
  groups: 'Qualifié des groupes',
  league: 'Qualifié de la ligue',
  'single-elimination': 'Qualifié',
  'double-elimination': 'Qualifié',
};

interface StandingRow {
  id: string;
  seed: number;
  wins: number;
  losses: number;
  behind: boolean;
  gamesWon: number;
  gamesLost: number;
  buchholz: number;
  opponents: string[];
  seen: ArenaMatch[];
}

const SECTION_TITLES: Record<Extract<Stage, 'upper' | 'lower' | 'final'>, string> = {
  upper: 'Upper bracket',
  lower: 'Lower bracket',
  final: 'Grande finale',
};

class EditionReader<Profile> {
  readonly entrants: Map<string, ArenaEntrant<Profile>>;
  readonly byId: Map<string, ArenaMatch>;
  readonly state: TournamentState;
  readonly plans: PhasePlan[];

  constructor(
    readonly edition: ArenaEditionRecord<unknown, Profile>,
    readonly viewer: Viewer,
  ) {
    this.entrants = new Map(edition.entrants.map(entrant => [entrant.id, entrant]));
    this.byId = new Map(edition.matches.map(match => [match.id, match]));
    this.state = tournamentOf(edition);
    this.plans = planFormat(edition.format, edition.size);
  }

  revealed(match: ArenaMatch | undefined): boolean {
    return Boolean(match && isRevealed(this.edition, match, this.viewer));
  }

  entrant(id: string): ArenaEntrantView<Profile> {
    return entrantView(this.entrants.get(id)!, this.viewer.userId);
  }

  private sourceLabel(source: SlotSource | null, match: ArenaMatch, side: 0 | 1): string {
    const feeder = source && this.byId.get(source.match);
    if (!feeder) {
      const previous = this.edition.format.phases[match.phase - 1];
      return previous && match.seeds?.[side] ? QUALIFIED_FROM[previous.kind] : 'À déterminer';
    }
    if (source.take === 'winner') return `Vainqueur ${matchCode(feeder)}`;
    if (source.take === 'loser') return `Perdant ${matchCode(feeder)}`;
    return 'À déterminer';
  }

  private qualifiersSeen(phase: number): boolean {
    if (phase === 0) return true;
    return phaseMatches(this.edition.matches, phase - 1).every(match => match.bye || !match.winner || this.revealed(match));
  }

  private qualifiersHidden(match: ArenaMatch): boolean {
    if (match.phase === 0) return false;
    const { phases } = this.edition.format;
    const previous = this.plans[match.phase - 1];
    const byRecord = previous.config.kind === 'swiss' && qualifiesByRecord(previous.config, previous.entrants);
    const decidedByStandings = !isElimination(phases[match.phase].kind) || !byRecord;
    return decidedByStandings && !this.qualifiersSeen(match.phase);
  }

  private hides(feeder: ArenaMatch | undefined): boolean {
    if (!feeder?.winner) return false;
    if (feeder.bye) return !this.feedersSeen(feeder);
    return !this.revealed(feeder);
  }

  private feedersSeen(match: ArenaMatch): boolean {
    return match.from.every(source => !source || !this.hides(this.byId.get(source.match)));
  }

  private slot(match: ArenaMatch, side: Side): ArenaSlotView<Profile> {
    const index = side === 'a' ? 0 : 1;
    const source = match.from[index];
    const feeder = source ? this.byId.get(source.match) : undefined;
    const id = side === 'a' ? match.a : match.b;
    if (match.bye && side === 'b') return { kind: 'pending', from: 'Exempté' };
    if (this.hides(feeder) || (id && this.qualifiersHidden(match))) return { kind: 'hidden', from: this.sourceLabel(source, match, index) };
    if (!id) return { kind: 'pending', from: this.sourceLabel(source, match, index) };
    return { kind: 'entrant', entrant: this.entrant(id) };
  }

  match(match: ArenaMatch): ArenaMatchView<Profile> {
    const a = this.slot(match, 'a');
    const b = this.slot(match, 'b');
    const visible = a.kind === 'entrant' && b.kind === 'entrant';
    const mine = [a, b].some(side => side.kind === 'entrant' && side.entrant.isMe);
    const base = {
      id: match.id,
      code: matchCode(match),
      phase: match.phase,
      stage: match.stage,
      round: match.round,
      slot: match.slot,
      bestOf: match.bestOf,
      ...((visible || (match.bye && a.kind === 'entrant')) && match.pool ? { pool: match.pool } : {}),
      a,
      b,
      mine,
    };
    if (match.bye) return { ...base, bye: true, state: 'skipped', watchable: false };
    if (isGrandFinalReset(match) && !this.feedersSeen(match)) return { ...base, state: 'scheduled', watchable: false };
    if (match.skipped) return { ...base, state: 'skipped', watchable: false };
    if (!match.winner) return { ...base, state: 'scheduled', watchable: false };
    if (!this.revealed(match)) return { ...base, state: 'unseen', watchable: visible };
    return { ...base, state: 'revealed', watchable: visible, wins: match.wins ?? undefined, winner: match.winner, games: match.games };
  }

  private round(stage: Stage, index: number, name: string, step: number | undefined, bestOf: number, matches: readonly ArenaMatch[], filterHidden: boolean): ArenaRoundView<Profile> {
    const views = matches.map(match => this.match(match));
    const shown = filterHidden ? views.filter(view => view.a.kind === 'entrant' || view.b.kind === 'entrant') : views;
    const scheduled = step === undefined ? undefined : this.edition.rounds[step];
    return {
      stage,
      index,
      name,
      bestOf: matches[0]?.bestOf ?? bestOf,
      resolvesAt: scheduled?.resolvesAt.toISOString() ?? null,
      resolved: scheduled?.resolved ?? false,
      matches: shown,
      concealed: shown.length < views.length,
    };
  }

  private rankingRounds(plan: PhasePlan, stage: Stage, count: number, matches: readonly ArenaMatch[], name: (round: number) => string): ArenaRoundView<Profile>[] {
    return Array.from({ length: count }, (_, round) =>
      this.round(
        stage,
        round,
        name(round),
        plan.firstStep + round,
        plan.config.bestOf,
        matches.filter(match => match.round === round),
        true,
      ),
    );
  }

  private standingView(row: StandingRow, status: StandingStatus, behind = row.behind): ArenaStandingView<Profile> {
    return { entrant: this.entrant(row.id), wins: row.wins, losses: row.losses, status, behind, gamesWon: row.gamesWon, gamesLost: row.gamesLost, buchholz: row.buchholz };
  }

  private recordTable(rows: readonly StandingRow[], status: (row: StandingRow) => StandingStatus): ArenaStandingView<Profile>[] {
    return rows
      .map(row => this.standingView(row, status(row)))
      .sort((left, right) => right.wins - left.wins || left.losses - right.losses || left.entrant.name.localeCompare(right.entrant.name));
  }

  private standingRows(members: readonly string[], matches: readonly ArenaMatch[]): StandingRow[] {
    const played = matches.filter(match => match.winner).sort((left, right) => left.round - right.round);
    const rows = members.map((id, seed) => {
      const own = played.filter(match => match.a === id || match.b === id);
      const firstUnseen = own.findIndex(match => !this.revealed(match));
      const seen = firstUnseen < 0 ? own : own.slice(0, firstUnseen);
      const [counted] = standingsOf([id], seen);
      return { id, seed, wins: counted.wins, losses: counted.losses, behind: seen.length < own.length, gamesWon: counted.gamesWon, gamesLost: counted.gamesLost, buchholz: 0, opponents: counted.opponents, seen };
    });
    const wins = new Map(rows.map(row => [row.id, row.wins]));
    for (const row of rows) row.buchholz = row.opponents.reduce((sum, opponent) => sum + (wins.get(opponent) ?? 0), 0);
    return rows;
  }

  private visibleRanking(rows: readonly StandingRow[]): StandingRow[] {
    const byId = new Map(rows.map(row => [row.id, row]));
    const seenBy = (id: string | null, match: ArenaMatch) => Boolean(id && byId.get(id)?.seen.includes(match));
    const mutual = [...new Set(rows.flatMap(row => row.seen))].filter(match => seenBy(match.a, match) && (match.bye || seenBy(match.b, match)));
    const standings: Standing[] = rows.map(row => ({ id: row.id, seed: row.seed, played: row.wins + row.losses, wins: row.wins, losses: row.losses, gamesWon: row.gamesWon, gamesLost: row.gamesLost, byes: 0, opponents: row.opponents, lastMatch: null }));
    return rankStandings(standings, this.edition.format.tiebreaks, mutual).map(standing => byId.get(standing.id)!);
  }

  private qualifyingPlaces(plan: PhasePlan): number {
    const { config } = plan;
    const last = plan.index === this.edition.format.phases.length - 1;
    if (config.kind === 'groups') return config.qualifiersPerGroup;
    return !isElimination(config.kind) && !last ? plan.advancing : 0;
  }

  private qualifiesByRecord(plan: PhasePlan): boolean {
    const { config } = plan;
    const last = plan.index === this.edition.format.phases.length - 1;
    return config.kind === 'swiss' && (last || qualifiesByRecord(config, plan.entrants));
  }

  private table(plan: PhasePlan): ArenaTableView {
    const byRecord = this.qualifiesByRecord(plan);
    const qualifying = byRecord ? 0 : this.qualifyingPlaces(plan);
    const next = this.edition.format.phases[plan.index + 1];
    return {
      qualifying: qualifying > 0 ? qualifying : null,
      qualifyingTo: next ? PHASE_LABELS[next.kind] : null,
      recordTarget: byRecord && plan.config.kind === 'swiss' ? plan.config.wins : null,
      tiebreaks: this.edition.format.tiebreaks.map(key => ({ key, label: TIEBREAK_LABELS[key] })),
      ranks: 'position',
    };
  }

  private rankedByRecord(plan: PhasePlan, rows: readonly StandingRow[], matches: readonly ArenaMatch[]): boolean {
    if (plan.config.kind !== 'swiss') return false;
    const everythingSeen = rows.every(row => !row.behind) && matches.every(match => match.winner);
    const settled = everythingSeen && matches.length > 0 && this.isComplete(plan);
    const last = plan.index === this.edition.format.phases.length - 1;
    return !settled || (this.qualifiesByRecord(plan) && !last);
  }

  private standings(plan: PhasePlan, members: readonly string[], matches: readonly ArenaMatch[]): ArenaStandingView<Profile>[] {
    const rows = this.standingRows(members, matches);
    const config = plan.config;
    const everythingSeen = rows.every(row => !row.behind) && matches.every(match => match.winner);
    const statusByRecord = this.qualifiesByRecord(plan);
    if (config.kind === 'swiss' && this.rankedByRecord(plan, rows, matches)) {
      return this.recordTable(rows, row => (statusByRecord ? swissStatus(row, config.wins) : 'active'));
    }
    const qualifying = this.qualifyingPlaces(plan);
    if (everythingSeen && matches.length > 0) {
      const memberSet = new Set(members);
      const ranked = rankedPhase(plan, phaseEntrants(this.state, this.plans, plan.index), this.edition.matches, this.edition.format).filter(standing => memberSet.has(standing.id));
      return ranked.map((standing, position) => {
        const row = rows.find(candidate => candidate.id === standing.id)!;
        const status: StandingStatus = config.kind === 'swiss' && statusByRecord ? swissStatus(row, config.wins) : qualifying === 0 ? 'active' : position < qualifying ? 'qualified' : 'eliminated';
        return this.standingView(row, status, false);
      });
    }
    return this.visibleRanking(rows).map(row => this.standingView(row, 'active'));
  }

  private eliminationSections(plan: PhasePlan, matches: readonly ArenaMatch[]): ArenaSectionView<Profile>[] {
    const totals = roundsByStage(matches);
    const stages: Extract<Stage, 'upper' | 'lower' | 'final'>[] = ['upper', 'lower', 'final'];
    return stages
      .filter(stage => (totals.get(stage) ?? 0) > 0)
      .map(stage => {
        const total = totals.get(stage)!;
        const rounds = Array.from({ length: total }, (_, round) => {
          const own = matches.filter(match => match.stage === stage && match.round === round);
          return this.round(stage, round, roundName(plan.config.kind, stage, round, total), own[0]?.step, plan.config.bestOf, own, false);
        });
        const title = plan.config.kind === 'single-elimination' ? 'Tableau' : SECTION_TITLES[stage];
        return { key: stage, title, layout: 'bracket' as const, rounds, standings: null, table: null };
      });
  }


  private sections(plan: PhasePlan): ArenaSectionView<Profile>[] {
    const { config } = plan;
    const matches = phaseMatches(this.edition.matches, plan.index);
    if (isElimination(config.kind)) return this.eliminationSections(plan, matches);
    const started = isPhaseStarted(plan, this.edition.matches) && this.edition.entrants.length > 0;
    const ranked = started && this.qualifiersSeen(plan.index);
    const members = started ? phaseEntrants(this.state, this.plans, plan.index) : [];
    if (config.kind === 'swiss') {
      const rounds = this.rankingRounds(plan, 'swiss', swissRoundCount(config), matches, round => roundName('swiss', 'swiss', round, plan.steps));
      const ids = members.map(member => member.id);
      const standings = ranked ? this.standings(plan, ids, matches) : null;
      const ranks = !ranked || this.rankedByRecord(plan, this.standingRows(ids, matches), matches) ? 'record' : 'position';
      return [{ key: 'swiss', title: 'Phase suisse', layout: 'rounds', rounds, standings, table: { ...this.table(plan), ranks } }];
    }
    if (config.kind === 'league') {
      const rounds = this.rankingRounds(plan, 'league', plan.steps, matches, round => `Journée ${round + 1}`);
      const standings = ranked ? this.standings(plan, members.map(member => member.id), matches) : null;
      return [{ key: 'league', title: 'Ligue', layout: 'rounds', rounds, standings, table: this.table(plan) }];
    }
    if (config.kind !== 'groups') return [];
    const groups = started ? groupMembers(members, config.groups) : Array.from({ length: config.groups }, () => []);
    return groups.map((group, index) => {
      const own = matches.filter(match => match.group === index);
      const count = started ? roundRobinRounds(group.length, config.legs) : plan.steps;
      const rounds = this.rankingRounds(plan, 'group', count, own, round => `Journée ${round + 1}`);
      const standings = ranked ? this.standings(plan, group.map(member => member.id), own) : null;
      return { key: `group-${index}`, title: `Groupe ${groupLabel(index)}`, layout: 'rounds' as const, rounds, standings, table: this.table(plan) };
    });
  }

  phases(): ArenaPhaseView<Profile>[] {
    return this.plans.map(plan => ({
      index: plan.index,
      kind: plan.config.kind,
      name: PHASE_LABELS[plan.config.kind],
      summary: describePhase(plan, this.plans.length),
      sections: this.sections(plan),
    }));
  }

  isComplete(plan: PhasePlan): boolean {
    return isPhaseComplete(plan, phaseEntrants(this.state, this.plans, plan.index), this.edition.matches);
  }
}

export function matchView<Profile>(edition: ArenaEditionRecord<unknown, Profile>, match: ArenaMatch, viewer: Viewer): ArenaMatchView<Profile> {
  return new EditionReader(edition, viewer).match(match);
}

export function editionView<Profile, Settings>(edition: ArenaEditionRecord<Settings, Profile>, discipline: Pick<ArenaDiscipline<Profile, Settings>, 'describeSettings'>, viewer: Viewer): ArenaEditionView<Profile> {
  const reader = new EditionReader(edition, viewer);
  const entrants = edition.entrants.length > 0 ? edition.entrants : edition.registrations;
  return {
    id: edition.id,
    discipline: edition.discipline,
    number: edition.number,
    status: edition.status,
    startsAt: edition.startsAt.toISOString(),
    size: edition.size,
    fillBots: edition.fillBots !== false,
    format: edition.format,
    formatSummary: describeFormat(edition.format, edition.size),
    settingsSummary: discipline.describeSettings(edition.settings),
    rewards: edition.rewards,
    entrants: entrants.map(entrant => entrantView(entrant, viewer.userId)),
    schedule: scheduleView(edition),
    phases: reader.phases(),
    nextEventAt: nextEventAt(edition)?.toISOString() ?? null,
    awardsAt: edition.awardsAt?.toISOString() ?? null,
  };
}

export function allMatchViews<Profile>(view: Pick<ArenaEditionView<Profile>, 'phases'>): ArenaMatchView<Profile>[] {
  return view.phases.flatMap(phase => phase.sections.flatMap(section => section.rounds.flatMap(round => round.matches)));
}

export function matchTitle(edition: ArenaEditionRecord, match: ArenaMatch): string {
  return matchRoundName(tournamentOf(edition), match);
}

function topRows<Profile>(totals: Map<string, number>, reader: EditionReader<Profile>) {
  return [...totals.entries()]
    .filter(([, value]) => value > 0)
    .sort(([leftId, left], [rightId, right]) => right - left || reader.entrants.get(leftId)!.name.localeCompare(reader.entrants.get(rightId)!.name))
    .slice(0, LEADERBOARD_SIZE)
    .map(([id, value]) => ({ entrant: reader.entrant(id), value }));
}

export function finalMatches(edition: Pick<ArenaEditionRecord, 'format' | 'entrants' | 'matches'>): ArenaMatch[] {
  return decidingMatches(tournamentOf(edition));
}

function finalSeen<Profile>(reader: EditionReader<Profile>): boolean {
  const { edition } = reader;
  const last = reader.plans[reader.plans.length - 1];
  if (isElimination(last.config.kind)) return reader.revealed(decisiveFinal(phaseMatches(edition.matches, last.index)));
  const deciding = finalMatches(edition);
  return reader.isComplete(last) && deciding.length > 0 && deciding.every(match => reader.revealed(match));
}

export function leaderboards<Profile>(
  edition: ArenaEditionRecord<unknown, Profile>,
  discipline: Pick<ArenaDiscipline, 'leaderboards'>,
  rows: readonly ArenaGameStatsRow[],
  viewer: Viewer,
): ArenaLeaderboards<Profile> {
  const reader = new EditionReader(edition, viewer);
  const totals = new Map(discipline.leaderboards.map(board => [board.key, new Map<string, number>()]));

  for (const row of rows) {
    const match = reader.byId.get(row.matchId);
    if (!match || !reader.revealed(match)) continue;
    for (const side of ['a', 'b'] as const) {
      const id = side === 'a' ? match.a : match.b;
      if (!id) continue;
      for (const [key, counts] of totals) counts.set(id, (counts.get(id) ?? 0) + (row.stats[side]?.[key] ?? 0));
    }
  }

  const shown = finalSeen(reader);
  const podium = placements(reader.state);
  const last = reader.plans[reader.plans.length - 1];
  const thirdPlaces = (): [ArenaEntrantView<Profile> | null, ArenaEntrantView<Profile> | null] => {
    if (!isElimination(last.config.kind)) {
      const [third, fourth] = podium.semifinalists.map(id => (shown ? reader.entrant(id) : null));
      return [third ?? null, fourth ?? null];
    }
    const { third, fourth } = podiumMatches(reader.state);
    const view = (match: ArenaMatch | null) => {
      const loser = match ? loserId(match) : null;
      return match && reader.revealed(match) && loser ? reader.entrant(loser) : null;
    };
    return [view(third), view(fourth)];
  };
  const [third, fourth] = thirdPlaces();

  const boards: ArenaLeaderboard<Profile>[] = discipline.leaderboards.map(board => ({ ...board, rows: topRows(totals.get(board.key)!, reader) }));
  return {
    scope: viewer.antiSpoiler ? 'revealed' : 'all',
    podium: {
      champion: shown && podium.champion ? reader.entrant(podium.champion) : null,
      finalist: shown && podium.finalist ? reader.entrant(podium.finalist) : null,
      third,
      fourth,
    },
    boards,
  };
}

export function hallEntry<Profile>(edition: ArenaEditionRecord<unknown, Profile>, viewer: Viewer): ArenaHallEntry<Profile> | null {
  const deciding = finalMatches(edition);
  if (deciding.length === 0 || !deciding.every(match => match.winner) || !edition.finishedAt) return null;
  const reader = new EditionReader(edition, viewer);
  const hidden = !finalSeen(reader);
  const { champion, finalist } = placements(reader.state);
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
