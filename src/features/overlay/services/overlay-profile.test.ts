import { test } from 'node:test';
import assert from 'node:assert/strict';
import { profileChallenges, profileLevel, profileRocketLeague, profileTournaments } from './overlay-profile';
import type { TournamentSource } from './overlay-cards';

const NOW = new Date('2026-12-17T19:00:00.000Z');
const NOW_S = NOW.getTime() / 1000;

test('niveau : progression reprise telle quelle, absent sans compte', () => {
  assert.deepEqual(profileLevel(null), { progress: null });
  assert.deepEqual(profileLevel({ level: 4, xp: 50, xpRequired: 150, percent: 1 / 3 }), {
    progress: { level: 4, xp: 50, xpRequired: 150, percent: 0.33 },
  });
});

test('niveau : l’XP vocale (1,5 par minute) part en entier, le client Rust attend des entiers', () => {
  assert.deepEqual(profileLevel({ level: 23, xp: 1234.5, xpRequired: 3755, percent: 0.3287 }), {
    progress: { level: 23, xp: 1234, xpRequired: 3755, percent: 0.33 },
  });
});

test('Rocket League : non lié, lié sans rank connu, lié avec ranks et âge du relevé', () => {
  assert.deepEqual(profileRocketLeague(null, NOW), { epicName: null, ranks: [], updated: null });
  assert.deepEqual(profileRocketLeague({ epicName: 'Alpha', ranks: [], takenAtS: null }, NOW), { epicName: 'Alpha', ranks: [], updated: null });
  const ranked = profileRocketLeague({ epicName: 'Alpha', ranks: [{ playlist: 'Doubles', rank: 'Diamant II · Div. 1', mmr: 1050 }], takenAtS: NOW_S - 3 * 3600 }, NOW);
  assert.equal(ranked.updated, 'Relevé il y a 3 h');
  assert.equal(ranked.ranks[0].mmr, 1050);
});

test('challenges : preuves du membre comptées, dernière preuve décrite, rien sans preuve', () => {
  const challenges = [{ id: 'c1', title: 'Pompes' }, { id: 'c2', title: 'Lecture' }];
  const proofs = [
    { challengeId: 'c1', status: 'validated', day: '2026-12-15', postedAt: new Date('2026-12-15T10:00:00Z') },
    { challengeId: 'c1', status: 'validated', day: '2026-12-16', postedAt: new Date('2026-12-16T10:00:00Z') },
    { challengeId: 'c1', status: 'pending', day: '2026-12-17', postedAt: new Date('2026-12-17T10:00:00Z') },
  ];
  assert.deepEqual(profileChallenges(challenges, proofs).challenges, [
    { title: 'Pompes', validated: 2, last: 'Preuve du 17/12 en attente de revue' },
    { title: 'Lecture', validated: 0, last: null },
  ]);
  const refused = [{ challengeId: 'c2', status: 'refused', day: '2026-12-17', postedAt: NOW }];
  assert.equal(profileChallenges(challenges, refused).challenges[1].last, 'Preuve du 17/12 refusée');
});

const tournament = (title: string, startOffsetS: number, participants: string[], second: string[] = []): TournamentSource => ({
  title,
  teamSize: 2,
  startTime: NOW_S + startOffsetS,
  secondChanceTime: NOW_S + startOffsetS + 900,
  estimated: false,
  participants,
  secondChanceParticipants: second,
});

test('tournois : seulement ceux où le membre est inscrit et qui restent à venir', () => {
  const list = [
    tournament('Plus tard', 7200, ['a']),
    tournament('Pas inscrit', 3600, ['b']),
    tournament('Commencé', -600, ['a'], ['a']),
    tournament('Bientôt', 1800, ['a']),
  ];
  assert.deepEqual(profileTournaments(list, 'a', NOW).tournaments.map(t => [t.name, t.entry, t.format]), [
    ['Commencé', 'Inscrit à la seconde chance', '2v2'],
    ['Bientôt', 'Inscrit', '2v2'],
    ['Plus tard', 'Inscrit', '2v2'],
  ]);
  assert.deepEqual(profileTournaments(list, 'z', NOW).tournaments, []);
});
