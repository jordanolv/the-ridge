import { revealKey, type ArenaEditionRecord, type ArenaEditionStore, type ArenaProfileStore, type ArenaViewerStore } from '../arena.ports';
import type { ArenaActionResult, ArenaFailureReason, ArenaGame, ArenaMatchDetail, ArenaProfileRecord, ArenaSpotlight, ArenaSummary } from '../arena.types';
import type { ArenaDiscipline, ArenaEntrant } from '../discipline';
import { allMatchViews, editionView, entrantView, finalMatches, hallEntry, leaderboards, matchTitle, matchView, type Viewer } from './arena-view';

export interface ArenaMember {
  id: string;
  displayName: string;
}

export interface ArenaPlayerDeps<Profile, Settings> {
  discipline: ArenaDiscipline<Profile, Settings>;
  editions: ArenaEditionStore<Settings, Profile>;
  profiles: ArenaProfileStore<Profile>;
  viewers: ArenaViewerStore;
  now: () => Date;
}

const HALL_OF_FAME_SIZE = 10;
const SAVE_ATTEMPTS = 4;

export const ARENA_MESSAGES: Record<ArenaFailureReason, string> = {
  'no-edition': 'Aucune édition n’est ouverte.',
  closed: 'Les inscriptions sont closes.',
  full: 'Le tableau est complet.',
  'no-profile': 'Crée ton joueur avant de t’inscrire.',
  'invalid-profile': 'Ce joueur ne respecte pas les règles de création.',
  'unknown-match': 'Ce match n’existe pas.',
  'not-played': 'Ce match n’a pas encore été joué.',
  hidden: 'Regarde d’abord les matchs qui mènent à celui-ci.',
};

const fail = <T>(reason: ArenaFailureReason): ArenaActionResult<T> => ({ ok: false, reason, message: ARENA_MESSAGES[reason] });

export type ArenaRevealTarget = { matchId: string } | 'all';

export class ArenaPlayerService<Profile = unknown, Settings = unknown> {
  constructor(private readonly deps: ArenaPlayerDeps<Profile, Settings>) {}

  get discipline(): ArenaDiscipline<Profile, Settings> {
    return this.deps.discipline;
  }

  async summary(member: ArenaMember): Promise<ArenaSummary<Profile>> {
    const { discipline } = this.deps;
    const [edition, profile, viewer, finished] = await Promise.all([this.currentEdition(), this.deps.profiles.get(member.id), this.viewer(member.id), this.deps.editions.finished(HALL_OF_FAME_SIZE)]);
    const board = boardOf(edition, finished);
    const stats = board ? await this.deps.editions.gameStats(board.id) : [];
    return {
      now: this.deps.now().toISOString(),
      discipline: discipline.view,
      edition: edition ? editionView(edition, discipline, viewer) : null,
      board: board ? editionView(board, discipline, viewer) : null,
      me: {
        profile,
        defaultName: member.displayName,
        registered: Boolean(edition?.registrations.some(entrant => entrant.id === member.id)),
        antiSpoiler: viewer.antiSpoiler,
      },
      leaderboards: board ? leaderboards(board, discipline, stats, viewer) : null,
      hallOfFame: finished.map(past => hallEntry(past, viewer)).filter(entry => entry !== null),
    };
  }

  async spotlight(userId: string): Promise<ArenaSpotlight | null> {
    const edition = await this.deps.editions.active();
    if (!edition || (edition.status !== 'registration' && edition.status !== 'running' && edition.status !== 'awards')) return null;
    const viewer = await this.viewer(userId);
    const view = editionView(edition, this.deps.discipline, viewer);
    return {
      discipline: this.deps.discipline.view,
      editionId: edition.id,
      number: edition.number,
      status: edition.status,
      startsAt: view.startsAt,
      nextEventAt: view.nextEventAt,
      entrants: edition.registrations.length,
      size: edition.size,
      registered: edition.registrations.some(entrant => entrant.id === userId),
      unseenMatches: allMatchViews(view).filter(match => match.state === 'unseen').length,
    };
  }

  async saveProfile(member: ArenaMember, raw: unknown): Promise<ArenaActionResult<ArenaProfileRecord<Profile>>> {
    const profile = this.deps.discipline.parseProfile(raw);
    if (!profile) return fail('invalid-profile');
    const record: ArenaProfileRecord<Profile> = { name: member.displayName, profile, updatedAt: this.deps.now().toISOString() };
    await this.deps.profiles.save(member.id, record);
    const edition = await this.deps.editions.active();
    if (edition?.status === 'registration' && edition.registrations.some(entrant => entrant.id === member.id)) {
      await this.deps.editions.updateRegistration(edition.id, entrantOf(member.id, record));
    }
    return { ok: true, data: record };
  }

  async register(member: ArenaMember, action: 'join' | 'leave'): Promise<ArenaActionResult<{ registered: boolean; entrants: number }>> {
    const record = await this.deps.profiles.get(member.id);
    if (action === 'join' && !record) return fail('no-profile');

    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
      const edition = await this.deps.editions.active();
      if (!edition) return fail('no-edition');
      if (edition.status !== 'registration') return fail('closed');
      const registered = edition.registrations.some(entrant => entrant.id === member.id);
      const count = edition.registrations.length;

      if (action === 'leave') {
        if (!registered || (await this.deps.editions.removeRegistration(edition.id, member.id))) {
          return { ok: true, data: { registered: false, entrants: registered ? count - 1 : count } };
        }
        continue;
      }

      const entrant = entrantOf(member.id, { ...record!, name: member.displayName });
      if (registered) {
        if (await this.deps.editions.updateRegistration(edition.id, entrant)) return { ok: true, data: { registered: true, entrants: count } };
        continue;
      }
      if (count >= edition.size) return fail('full');
      if (await this.deps.editions.addRegistration(edition.id, entrant, edition.size)) return { ok: true, data: { registered: true, entrants: count + 1 } };
    }
    throw new Error(`Inscription ${this.deps.discipline.view.name} : conflits répétés`);
  }

  async setAntiSpoiler(userId: string, enabled: boolean): Promise<void> {
    const before = await this.deps.viewers.get(userId);
    await this.deps.viewers.setAntiSpoiler(userId, enabled);
    if (!enabled || before.antiSpoiler) return;
    const [edition, finished] = await Promise.all([this.currentEdition(), this.deps.editions.finished(HALL_OF_FAME_SIZE)]);
    const shown = [edition, boardOf(edition, finished)].filter((candidate): candidate is ArenaEditionRecord<Settings, Profile> => candidate !== null);
    const keys = [
      ...shown.flatMap(candidate => candidate.matches.filter(match => match.winner).map(match => revealKey(candidate.id, match.id))),
      ...finished.flatMap(past =>
        finalMatches(past)
          .filter(match => match.winner)
          .map(match => revealKey(past.id, match.id)),
      ),
    ];
    await this.deps.viewers.reveal(userId, [...new Set(keys)]);
  }

  async reveal(userId: string, target: ArenaRevealTarget, editionId?: string): Promise<ArenaActionResult<{ revealed: number }>> {
    const edition = await this.editionFor(editionId);
    if (!edition) return fail('no-edition');
    const played = edition.matches.filter(match => match.winner);
    if (target === 'all') {
      await this.deps.viewers.reveal(
        userId,
        played.map(match => revealKey(edition.id, match.id)),
      );
      return { ok: true, data: { revealed: played.length } };
    }
    const match = edition.matches.find(candidate => candidate.id === target.matchId);
    if (!match) return fail('unknown-match');
    if (!match.winner) return fail('not-played');
    if (!matchView(edition, match, await this.viewer(userId)).watchable) return fail('hidden');
    await this.deps.viewers.reveal(userId, [revealKey(edition.id, match.id)]);
    return { ok: true, data: { revealed: 1 } };
  }

  async revealFinal(userId: string, editionId: string): Promise<ArenaActionResult<{ revealed: number }>> {
    const edition = await this.deps.editions.byId(editionId);
    const finals = edition ? finalMatches(edition).filter(match => match.winner) : [];
    if (!edition || finals.length === 0) return fail('unknown-match');
    await this.deps.viewers.reveal(
      userId,
      finals.map(match => revealKey(edition.id, match.id)),
    );
    return { ok: true, data: { revealed: finals.length } };
  }

  async matchDetail(userId: string, matchId: string, editionId?: string): Promise<ArenaActionResult<ArenaMatchDetail<Profile, ArenaGame>>> {
    const edition = await this.editionFor(editionId);
    const match = edition?.matches.find(candidate => candidate.id === matchId);
    if (!edition || !match) return fail('unknown-match');
    if (!match.winner || !match.a || !match.b) return fail('not-played');
    if (!matchView(edition, match, await this.viewer(userId)).watchable) return fail('hidden');
    const entrants = new Map(edition.entrants.map(entrant => [entrant.id, entrant]));
    const fullView: Viewer = { userId, antiSpoiler: false, revealed: new Set() };
    return {
      ok: true,
      data: {
        match: matchView(edition, match, fullView),
        title: matchTitle(edition, match),
        a: entrantView(entrants.get(match.a)!, userId),
        b: entrantView(entrants.get(match.b)!, userId),
        games: await this.deps.editions.games(edition.id, match.id),
      },
    };
  }

  private async currentEdition(): Promise<ArenaEditionRecord<Settings, Profile> | null> {
    return (await this.deps.editions.active()) ?? (await this.deps.editions.latest());
  }

  private async editionFor(editionId: string | undefined): Promise<ArenaEditionRecord<Settings, Profile> | null> {
    if (editionId) return this.deps.editions.byId(editionId);
    const [edition, finished] = await Promise.all([this.currentEdition(), this.deps.editions.finished(1)]);
    return boardOf(edition, finished) ?? edition;
  }

  private async viewer(userId: string): Promise<Viewer> {
    return { userId, ...(await this.deps.viewers.get(userId)) };
  }
}

function boardOf<Edition extends Pick<ArenaEditionRecord, 'matches'>>(edition: Edition | null, finished: readonly Edition[]): Edition | null {
  if (edition && edition.matches.length > 0) return edition;
  return finished[0] ?? null;
}

function entrantOf<Profile>(userId: string, record: ArenaProfileRecord<Profile>): ArenaEntrant<Profile> {
  return { id: userId, name: record.name, isBot: false, profile: record.profile };
}
