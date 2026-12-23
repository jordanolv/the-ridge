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
import { editionView, entrantView, hallEntry, isRevealed, leaderboards, matchView, type Viewer } from './kickoff-view';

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
};

const fail = <T>(reason: KickoffFailureReason): KickoffActionResult<T> => ({ ok: false, reason, message: KICKOFF_MESSAGES[reason] });

export class KickoffPlayerService {
  constructor(private readonly deps: KickoffPlayerDeps) {}

  async summary(member: KickoffMember): Promise<KickoffSummary> {
    const [edition, profile, viewer, finished] = await Promise.all([
      this.currentEdition(),
      this.deps.players.get(member.id),
      this.viewer(member.id),
      this.deps.editions.finished(HALL_OF_FAME_SIZE),
    ]);
    const stats = edition && edition.matches.length > 0 ? await this.deps.editions.gameStats(edition.id) : [];
    return {
      now: this.deps.now().toISOString(),
      edition: edition ? editionView(edition, viewer) : null,
      me: {
        profile,
        defaultName: member.displayName,
        registered: Boolean(edition?.registrations.some(entrant => entrant.id === member.id)),
        antiSpoiler: viewer.antiSpoiler,
      },
      leaderboards: edition && edition.matches.length > 0 ? leaderboards(edition, stats, viewer) : null,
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
      bracketSize: edition.bracketSize,
      registered: edition.registrations.some(entrant => entrant.id === userId),
      unseenMatches: view.rounds.flatMap(round => round.matches).filter(match => match.state === 'unseen').length,
    };
  }

  async saveProfile(member: KickoffMember, raw: unknown): Promise<KickoffActionResult<KickoffPlayerProfile>> {
    const input = parseProfileInput(raw);
    if (!input) return fail('invalid-profile');
    const profile: KickoffPlayerProfile = { name: member.displayName, ...input, updatedAt: this.deps.now().toISOString() };
    await this.deps.players.save(member.id, profile);
    await this.mutateRegistration(edition => {
      const index = edition.registrations.findIndex(entrant => entrant.id === member.id);
      if (index < 0) return null;
      const registrations = [...edition.registrations];
      registrations[index] = entrantOf(member.id, profile);
      return registrations;
    });
    return { ok: true, data: profile };
  }

  async register(member: KickoffMember, action: 'join' | 'leave'): Promise<KickoffActionResult<{ registered: boolean; entrants: number }>> {
    const profile = await this.deps.players.get(member.id);
    if (action === 'join' && !profile) return fail('no-profile');

    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
      const edition = await this.deps.editions.active();
      if (!edition) return fail('no-edition');
      if (edition.status !== 'registration') return fail('closed');
      const others = edition.registrations.filter(entrant => entrant.id !== member.id);
      if (action === 'join' && others.length >= edition.bracketSize) return fail('full');
      const registrations = action === 'join' ? [...others, entrantOf(member.id, { ...profile!, name: member.displayName })] : others;
      if (await this.deps.editions.save({ ...edition, registrations })) {
        return { ok: true, data: { registered: action === 'join', entrants: registrations.length } };
      }
    }
    throw new Error('Inscription Kickoff : conflits répétés');
  }

  async setAntiSpoiler(userId: string, enabled: boolean): Promise<void> {
    await this.deps.viewers.setAntiSpoiler(userId, enabled);
  }

  async reveal(userId: string, target: { matchId: string } | 'all'): Promise<KickoffActionResult<{ revealed: number }>> {
    const edition = await this.currentEdition();
    if (!edition) return fail('no-edition');
    const played = edition.matches.filter(match => match.winner);
    const matches = target === 'all' ? played : played.filter(match => match.id === target.matchId);
    if (target !== 'all' && matches.length === 0) {
      return fail(edition.matches.some(match => match.id === target.matchId) ? 'not-played' : 'unknown-match');
    }
    await this.deps.viewers.reveal(userId, matches.map(match => revealKey(edition.id, match.id)));
    return { ok: true, data: { revealed: matches.length } };
  }

  async revealFinal(userId: string, editionId: string): Promise<KickoffActionResult<{ revealed: number }>> {
    const edition = await this.deps.editions.byId(editionId);
    const final = edition?.matches.reduce<typeof edition.matches[number] | null>((best, match) => (!best || match.round > best.round ? match : best), null);
    if (!edition || !final?.winner) return fail('unknown-match');
    await this.deps.viewers.reveal(userId, [revealKey(edition.id, final.id)]);
    return { ok: true, data: { revealed: 1 } };
  }

  async matchDetail(userId: string, matchId: string): Promise<KickoffActionResult<KickoffMatchDetail>> {
    const edition = await this.currentEdition();
    const match = edition?.matches.find(candidate => candidate.id === matchId);
    if (!edition || !match) return fail('unknown-match');
    if (!match.winner || !match.a || !match.b) return fail('not-played');
    const entrants = new Map(edition.entrants.map(entrant => [entrant.id, entrant]));
    const fullView: Viewer = { userId, antiSpoiler: false, revealed: new Set() };
    return {
      ok: true,
      data: {
        match: matchView(edition, match, fullView),
        a: entrantView(entrants.get(match.a)!, userId),
        b: entrantView(entrants.get(match.b)!, userId),
        games: await this.deps.editions.games(edition.id, match.id),
      },
    };
  }

  async isMatchRevealed(userId: string, matchId: string): Promise<boolean> {
    const edition = await this.currentEdition();
    const match = edition?.matches.find(candidate => candidate.id === matchId);
    return Boolean(edition && match && isRevealed(edition, match, await this.viewer(userId)));
  }

  private async currentEdition(): Promise<KickoffEditionRecord | null> {
    return (await this.deps.editions.active()) ?? (await this.deps.editions.latest());
  }

  private async viewer(userId: string): Promise<Viewer> {
    return { userId, ...(await this.deps.viewers.get(userId)) };
  }

  private async mutateRegistration(change: (edition: KickoffEditionRecord) => KickoffEntrant[] | null): Promise<void> {
    for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt++) {
      const edition = await this.deps.editions.active();
      if (!edition || edition.status !== 'registration') return;
      const registrations = change(edition);
      if (!registrations || (await this.deps.editions.save({ ...edition, registrations }))) return;
    }
  }
}

function entrantOf(userId: string, profile: KickoffPlayerProfile): KickoffEntrant {
  return { id: userId, name: profile.name, isBot: false, stats: profile.stats, car: profile.car };
}
