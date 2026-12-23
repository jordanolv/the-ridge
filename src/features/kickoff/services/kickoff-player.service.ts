import type { KickoffEntrant } from '../bracket/bracket';
import {
  revealKey,
  type KickoffEditionRecord,
  type KickoffEditionStore,
  type KickoffPlayerStore,
  type KickoffViewerStore,
} from '../kickoff.ports';
import { parseProfileInput } from '../kickoff.rules';
import type {
  KickoffActionResult,
  KickoffFailureReason,
  KickoffMatchDetail,
  KickoffPlayerProfile,
  KickoffSpotlight,
  KickoffSummary,
} from '../kickoff.types';
import { allMatchViews, editionView, entrantView, finalMatches, hallEntry, leaderboards, matchTitle, matchView, type Viewer } from './kickoff-view';

export interface KickoffMember {
  id: string;
  displayName: string;
}

export interface KickoffPlayerDeps {
  editions: KickoffEditionStore;
  players: KickoffPlayerStore;
  viewers: KickoffViewerStore;
  now: () => Date;
}

const HALL_OF_FAME_SIZE = 10;
const SAVE_ATTEMPTS = 4;

export const KICKOFF_MESSAGES: Record<KickoffFailureReason, string> = {
  'no-edition': 'Aucune édition de la Kickoff n’est ouverte.',
  closed: 'Les inscriptions sont closes.',
  full: 'Le tableau est complet.',
  'no-profile': 'Crée ton joueur avant de t’inscrire.',
  'invalid-profile': 'Ce joueur ne respecte pas le budget de points.',
  'unknown-match': 'Ce match n’existe pas.',
  'not-played': 'Ce match n’a pas encore été joué.',
  hidden: 'Regarde d’abord les matchs qui mènent à celui-ci.',
};

const fail = <T>(reason: KickoffFailureReason): KickoffActionResult<T> => ({ ok: false, reason, message: KICKOFF_MESSAGES[reason] });

export type KickoffRevealTarget = { matchId: string } | 'all';

export class KickoffPlayerService {
  constructor(private readonly deps: KickoffPlayerDeps) {}

  async summary(member: KickoffMember): Promise<KickoffSummary> {
    const [edition, profile, viewer, finished] = await Promise.all([
      this.currentEdition(),
      this.deps.players.get(member.id),
      this.viewer(member.id),
      this.deps.editions.finished(HALL_OF_FAME_SIZE),
    ]);
    const board = boardOf(edition, finished);
    const stats = board ? await this.deps.editions.gameStats(board.id) : [];
    return {
      now: this.deps.now().toISOString(),
      edition: edition ? editionView(edition, viewer) : null,
      board: board ? editionView(board, viewer) : null,
      me: {
        profile,
        defaultName: member.displayName,
        registered: Boolean(edition?.registrations.some(entrant => entrant.id === member.id)),
        antiSpoiler: viewer.antiSpoiler,
      },
      leaderboards: board ? leaderboards(board, stats, viewer) : null,
      hallOfFame: finished.map(past => hallEntry(past, viewer)).filter(entry => entry !== null),
    };
  }

  async spotlight(userId: string): Promise<KickoffSpotlight | null> {
    const edition = await this.deps.editions.active();
    if (!edition || (edition.status !== 'registration' && edition.status !== 'running' && edition.status !== 'awards')) return null;
    const viewer = await this.viewer(userId);
    const view = editionView(edition, viewer);
    return {
      editionId: edition.id,
      number: edition.number,
      status: edition.status,
      startsAt: view.startsAt,
      nextEventAt: view.nextEventAt,
      entrants: edition.registrations.length,
      bracketSize: edition.config.bracketSize,
      registered: edition.registrations.some(entrant => entrant.id === userId),
      unseenMatches: allMatchViews(view).filter(match => match.state === 'unseen').length,
    };
  }

  async saveProfile(member: KickoffMember, raw: unknown): Promise<KickoffActionResult<KickoffPlayerProfile>> {
    const input = parseProfileInput(raw);
    if (!input) return fail('invalid-profile');
    const profile: KickoffPlayerProfile = { name: member.displayName, ...input, updatedAt: this.deps.now().toISOString() };
    await this.deps.players.save(member.id, profile);
    const edition = await this.deps.editions.active();
    if (edition?.status === 'registration' && edition.registrations.some(entrant => entrant.id === member.id)) {
      await this.deps.editions.updateRegistration(edition.id, entrantOf(member.id, profile));
    }
    return { ok: true, data: profile };
  }

  async register(member: KickoffMember, action: 'join' | 'leave'): Promise<KickoffActionResult<{ registered: boolean; entrants: number }>> {
    const profile = await this.deps.players.get(member.id);
    if (action === 'join' && !profile) return fail('no-profile');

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

      const entrant = entrantOf(member.id, { ...profile!, name: member.displayName });
      if (registered) {
        if (await this.deps.editions.updateRegistration(edition.id, entrant)) return { ok: true, data: { registered: true, entrants: count } };
        continue;
      }
      if (count >= edition.config.bracketSize) return fail('full');
      if (await this.deps.editions.addRegistration(edition.id, entrant, edition.config.bracketSize)) return { ok: true, data: { registered: true, entrants: count + 1 } };
    }
    throw new Error('Inscription Kickoff : conflits répétés');
  }

  async setAntiSpoiler(userId: string, enabled: boolean): Promise<void> {
    const before = await this.deps.viewers.get(userId);
    await this.deps.viewers.setAntiSpoiler(userId, enabled);
    if (!enabled || before.antiSpoiler) return;
    const [edition, finished] = await Promise.all([this.currentEdition(), this.deps.editions.finished(HALL_OF_FAME_SIZE)]);
    const shown = [edition, boardOf(edition, finished)].filter((candidate): candidate is KickoffEditionRecord => candidate !== null);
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

  async reveal(userId: string, target: KickoffRevealTarget, editionId?: string): Promise<KickoffActionResult<{ revealed: number }>> {
    const edition = await this.editionFor(editionId);
    if (!edition) return fail('no-edition');
    const played = edition.matches.filter(match => match.winner);
    if (target === 'all') {
      await this.deps.viewers.reveal(userId, played.map(match => revealKey(edition.id, match.id)));
      return { ok: true, data: { revealed: played.length } };
    }
    const match = edition.matches.find(candidate => candidate.id === target.matchId);
    if (!match) return fail('unknown-match');
    if (!match.winner) return fail('not-played');
    if (!matchView(edition, match, await this.viewer(userId)).watchable) return fail('hidden');
    await this.deps.viewers.reveal(userId, [revealKey(edition.id, match.id)]);
    return { ok: true, data: { revealed: 1 } };
  }

  async revealFinal(userId: string, editionId: string): Promise<KickoffActionResult<{ revealed: number }>> {
    const edition = await this.deps.editions.byId(editionId);
    const finals = edition ? finalMatches(edition).filter(match => match.winner) : [];
    if (!edition || finals.length === 0) return fail('unknown-match');
    await this.deps.viewers.reveal(
      userId,
      finals.map(match => revealKey(edition.id, match.id)),
    );
    return { ok: true, data: { revealed: finals.length } };
  }

  async matchDetail(userId: string, matchId: string, editionId?: string): Promise<KickoffActionResult<KickoffMatchDetail>> {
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

  private async currentEdition(): Promise<KickoffEditionRecord | null> {
    return (await this.deps.editions.active()) ?? (await this.deps.editions.latest());
  }

  private async editionFor(editionId: string | undefined): Promise<KickoffEditionRecord | null> {
    if (editionId) return this.deps.editions.byId(editionId);
    const [edition, finished] = await Promise.all([this.currentEdition(), this.deps.editions.finished(1)]);
    return boardOf(edition, finished) ?? edition;
  }

  private async viewer(userId: string): Promise<Viewer> {
    return { userId, ...(await this.deps.viewers.get(userId)) };
  }
}

function boardOf(edition: KickoffEditionRecord | null, finished: readonly KickoffEditionRecord[]): KickoffEditionRecord | null {
  if (edition && edition.matches.length > 0) return edition;
  return finished[0] ?? null;
}

function entrantOf(userId: string, profile: KickoffPlayerProfile): KickoffEntrant {
  return { id: userId, name: profile.name, isBot: false, stats: profile.stats, car: profile.car };
}
