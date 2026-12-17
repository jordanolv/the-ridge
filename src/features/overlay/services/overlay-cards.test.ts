import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  challengesCard,
  gamesCard,
  leaderboardCard,
  nextPartyCard,
  rocketLeagueCard,
  type ArcadeSource,
  type ChallengeSource,
  type MemberLookup,
  type PartySource,
} from './overlay-cards';

const NOW = new Date('2026-12-17T10:00:00Z');
const NOW_S = NOW.getTime() / 1000;
const member: MemberLookup = (id, storedName) => ({ name: storedName ?? `Pseudo ${id}`, avatar: `cle-${id}` });
const hasNoDiscordId = (payload: unknown) => !/\b\d{17,20}\b|discordId/.test(JSON.stringify(payload));

test('classement : top 5 de la semaine, sans les membres à zéro ni identifiant', () => {
  const card = leaderboardCard(
    [
      { discordId: '100000000000000001', name: 'Joon', points: 300 },
      { discordId: '100000000000000002', name: 'Léo', points: 0 },
      { discordId: '100000000000000003', name: 'Max', points: 900 },
      ...['4', '5', '6', '7'].map((n, i) => ({ discordId: `10000000000000000${n}`, name: `M${n}`, points: 100 - i })),
    ],
    (id, name) => ({ name: name!, avatar: null }),
  );
  assert.equal(card.period, 'Cette semaine');
  assert.deepEqual(card.entries.map(e => [e.rank, e.name, e.points]), [[1, 'Max', 900], [2, 'Joon', 300], [3, 'M4', 100], [4, 'M5', 99], [5, 'M6', 98]]);
  assert.ok(hasNoDiscordId(card));
});

test('Rocket League : lignes par playlist, relevé (en secondes, comme le bot) daté du rang le plus ancien affiché', () => {
  const card = rocketLeagueCard(
    3,
    [
      { label: 'Duel', rows: [{ discordId: 'a', rank: 'Champion I · Div. 2', mmr: 1180, takenAtS: NOW_S - 3 * 3_600 }] },
      { label: 'Doubles', rows: [{ discordId: 'b', rank: 'Diamant III', mmr: 1010, takenAtS: NOW_S - 26 * 3_600 }] },
      { label: 'Standard', rows: [] },
    ],
    null,
    member,
    NOW,
  );
  assert.equal(card.linkedCount, 3);
  assert.equal(card.tournaments, null);
  assert.deepEqual(card.playlists[0], { label: 'Duel', rows: [{ rank: 'Champion I · Div. 2', mmr: 1180, name: 'Pseudo a', avatar: 'cle-a' }] });
  assert.equal(card.updated, 'Relevé il y a 26 h');
  assert.equal(rocketLeagueCard(0, [{ label: 'Duel', rows: [] }], [], member, NOW).updated, null);
});

const at = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

test('Rocket League : tournois à venir ou en seconde chance, inscrits nommés, sans capacité inventée', () => {
  const tournament = (title: string, start: string, over = {}) => ({
    title, teamSize: 2, startTime: at(start), secondChanceTime: at(start) + 900, estimated: false,
    participants: [] as string[], secondChanceParticipants: [] as string[], ...over,
  });
  const card = rocketLeagueCard(1, [], [
    tournament('2v2 Hoops', '2026-12-17T19:00:00Z'),
    tournament('2v2 Soccar', '2026-12-17T09:50:00Z', { participants: ['a'], secondChanceParticipants: ['b', 'c'] }),
    tournament('2v2 Fini', '2026-12-17T08:00:00Z'),
    tournament('3v3 Rumble', '2026-12-18T19:00:00Z', { teamSize: 3, secondChanceTime: null, estimated: true }),
    tournament('2v2 Trop loin', '2026-12-19T19:00:00Z'),
  ], member, NOW);

  assert.deepEqual(card.tournaments?.map(t => t.name), ['2v2 Soccar', '2v2 Hoops', '3v3 Rumble']);
  assert.deepEqual(card.tournaments?.[0], {
    name: '2v2 Soccar', format: '2v2', when: "Aujourd'hui · 10:50", open: false, status: 'Commencé · seconde chance à 11:05',
    estimated: false, registeredCount: 1, registered: [{ name: 'Pseudo a', avatar: 'cle-a' }], secondChance: 'Seconde chance 11:05 · 2 inscrits',
  });
  assert.equal(card.tournaments?.[1].status, 'Inscriptions ouvertes');
  assert.equal(card.tournaments?.[2].when, 'Demain · 20:00');
  assert.equal(card.tournaments?.[2].secondChance, null);
  assert.equal(card.tournaments?.[2].estimated, true);
  assert.ok(!JSON.stringify(card).includes('places'));
});

const party = (over: Partial<PartySource>): PartySource => ({
  name: 'Soirée', game: 'Valorant', dateTime: new Date('2026-12-17T20:00:00Z'), maxSlots: 5, participants: [], status: 'pending', ...over,
});

test('prochaine soirée : celle en cours d\'abord, sinon la plus proche, horaires de Paris', () => {
  assert.deepEqual(nextPartyCard([], member, NOW), { party: null });

  const pending = nextPartyCard([party({ name: 'Plus tard', dateTime: new Date('2026-12-19T19:30:00Z') }), party({ name: 'Ce soir', participants: ['a', 'b'] })], member, NOW);
  assert.deepEqual(pending.party, {
    name: 'Ce soir', game: 'Valorant', when: "Aujourd'hui · 21:00", live: false, slotsLeft: 3, participantCount: 2,
    participants: [{ name: 'Pseudo a', avatar: 'cle-a' }, { name: 'Pseudo b', avatar: 'cle-b' }],
  });

  const live = nextPartyCard([party({ name: 'Ce soir' }), party({ name: 'Lancée', status: 'started', participants: ['1', '2', '3', '4', '5', '6', '7'] })], member, NOW);
  assert.equal(live.party?.name, 'Lancée');
  assert.equal(live.party?.when, 'En cours');
  assert.equal(live.party?.slotsLeft, 0);
  assert.equal(live.party?.participantCount, 7);
  assert.equal(live.party?.participants.length, 5);
});

const relay = (over: Partial<ChallengeSource>): ChallengeSource => ({
  title: 'Pompes', unit: 'pompes', status: 'published', currentTarget: 12, finalTarget: 100, streak: 4,
  lastValidatedDay: '2026-12-16', completedDay: null, nextMilestone: 20, ...over,
});

test('challenges : seulement les défis publiés, avancement du jour et palier suivant', () => {
  const card = challengesCard([relay({}), relay({ title: 'Brouillon', status: 'draft' }), relay({ title: 'Clos', status: 'closed' })], '2026-12-17');
  assert.deepEqual(card.challenges, [{
    title: 'Pompes', goal: "Aujourd'hui : 12 pompes · objectif 100", streak: 4, doneToday: false, completed: false,
    nextMilestone: 'Palier collectif à 20 pompes',
  }]);

  const [done] = challengesCard([relay({ lastValidatedDay: '2026-12-17', finalTarget: null, nextMilestone: null })], '2026-12-17').challenges;
  assert.equal(done.doneToday, true);
  assert.equal(done.goal, 'Demain : 12 pompes', 'validé aujourd\'hui : currentTarget est déjà le palier du lendemain');
  assert.equal(done.nextMilestone, null);

  const [completed] = challengesCard([relay({ completedDay: '2026-12-10' })], '2026-12-17').challenges;
  assert.equal(completed.goal, 'Objectif atteint : 100 pompes');
  assert.equal(completed.nextMilestone, null);
});

const arcade = (over: Partial<ArcadeSource>): ArcadeSource => ({
  game: 'justePrix', enabled: true, active: false, players: 0, endsAt: null, registrationEndsAt: null, nextSpawnAt: null, ...over,
});
const quiz = { enabled: true, activeUntil: null, answerCount: 0 };

test('jeux : jeu d\'arcade du jour puis quiz, sans réponse ni cible', () => {
  const live = gamesCard(
    { enabled: true, activeUntil: new Date('2026-12-17T18:00:00Z'), answerCount: 1 },
    arcade({ active: true, players: 6, endsAt: new Date('2026-12-17T20:00:00Z') }),
    NOW,
  );
  assert.deepEqual(live.games, [
    { name: 'Juste Prix', state: 'live', detail: "6 estimations · jusqu'à 21:00" },
    { name: 'Quiz', state: 'live', detail: "1 réponse · jusqu'à 19:00" },
  ]);

  assert.deepEqual(gamesCard(quiz, arcade({ game: 'bingo', nextSpawnAt: new Date('2026-12-17T11:00:00Z') }), NOW).games[0],
    { name: 'Bingo', state: 'upcoming', detail: "Aujourd'hui à 12:00" });
  assert.deepEqual(gamesCard(quiz, arcade({ game: 'enigme', nextSpawnAt: new Date('2026-12-18T11:00:00Z') }), NOW).games[0],
    { name: 'Énigme', state: 'idle', detail: 'Pas de partie en cours' });
  assert.equal(
    gamesCard(quiz, arcade({ game: 'avalanche', active: true, players: 9, registrationEndsAt: new Date('2026-12-17T12:00:00Z') }), NOW).games[0].detail,
    "9 inscrits · inscriptions jusqu'à 13:00",
  );
  assert.equal(gamesCard(quiz, arcade({ game: 'avalanche', active: true, players: 9, registrationEndsAt: new Date('2026-12-17T09:00:00Z') }), NOW).games[0].detail,
    '9 participants · éliminations en cours');
  assert.deepEqual(gamesCard({ ...quiz, activeUntil: new Date('2026-12-17T09:00:00Z') }, null, NOW).games, [{ name: 'Quiz', state: 'idle', detail: 'Pas de quiz en cours' }]);
  assert.deepEqual(gamesCard({ ...quiz, enabled: false }, arcade({ enabled: false }), NOW).games, []);
});
