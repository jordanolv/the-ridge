import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGamesSummary } from './activity-games';
import { proof, relay, SECRETS, snapshot, TODAY } from '../testing/games-fixtures';

const serialized = (value: unknown) => JSON.stringify(value);

test('le relais actif montre progression, paliers de récompense, contributeurs et le statut du membre', () => {
  const [card] = buildGamesSummary(snapshot()).challenges;

  assert.equal(card.title, 'Vitesse en descente');
  assert.equal(card.currentTarget, 86);
  assert.equal(card.streak, 3);
  assert.equal(card.totalTiers, 6);
  assert.deepEqual(card.record, { target: 84, streak: 3, day: '2026-12-17' });
  assert.equal(card.safeUntil, '2026-12-19');
  assert.deepEqual(card.milestones, [
    { target: 82, money: 30, reachedDay: '2026-12-16' },
    { target: 88, money: 60, reachedDay: null },
  ]);
  assert.deepEqual(card.contributors.map(c => c.name), ['Alice', 'Bob', 'Carol']);
  assert.deepEqual(card.me, { status: { kind: 'open', target: 86 }, tiers: 1, earned: 55 });
  assert.deepEqual(card.thread, { url: 'https://discord.com/channels/111111111111111111/555555555555555555', label: 'Fil des preuves' });
});

test('statut du jour : délai par joueur, palier du jour déjà validé, preuve en attente, relais terminé', () => {
  const cooldown = buildGamesSummary(snapshot({ userId: 'carol' })).challenges[0].me.status;
  assert.deepEqual(cooldown, { kind: 'cooldown', eligibleFrom: '2026-12-20' });

  const doneToday = relay({
    state: { ...relay().state, lastValidatedDay: TODAY, streak: 4, currentTarget: 88 },
    contributions: [...relay().contributions, { ...relay().contributions[0], userId: 'dave', day: TODAY, proofId: 'p-dave' }],
  });
  assert.deepEqual(buildGamesSummary(snapshot({ challenges: [doneToday] })).challenges[0].me.status, { kind: 'day-done', byName: 'Dave' });

  const pending = buildGamesSummary(snapshot({ myProofs: [proof('alice', 'pending')] }));
  assert.deepEqual(pending.challenges[0].me.status, { kind: 'pending', day: TODAY });

  const completed = relay({ state: { ...relay().state, completedDay: '2026-12-17' } });
  assert.deepEqual(buildGamesSummary(snapshot({ challenges: [completed] })).challenges[0].me.status, { kind: 'completed' });
});

test('aucun relais publié : liste vide, un défi clos ou en brouillon n’apparaît pas', () => {
  assert.deepEqual(buildGamesSummary(snapshot({ challenges: [] })).challenges, []);
  const hidden = [relay({ status: 'closed' }), relay({ id: 'draft', status: 'draft' })];
  assert.deepEqual(buildGamesSummary(snapshot({ challenges: hidden })).challenges, []);
});

test('une preuve n’expose ni sa pièce jointe ni celles des autres', () => {
  const summary = buildGamesSummary(snapshot({ myProofs: [proof('alice', 'pending')] }));
  assert.ok(!serialized(summary).includes(SECRETS.proofAttachment));
  assert.ok(!serialized(summary).includes('attachments'));
});

test('énigme en cours : résolveurs déjà annoncés et état personnel, sans chrono ni horaire de résolution', () => {
  const summary = buildGamesSummary(snapshot());
  const enigme = summary.daily.find(game => game.id === 'enigme')!;

  assert.equal(enigme.phase, 'live');
  assert.equal(enigme.scheduledToday, true);
  assert.equal(enigme.players, null);
  assert.equal(enigme.joined, true);
  assert.deepEqual(enigme.enigme, {
    typeLabel: '🎭 Charade',
    maxAttempts: 3,
    solvers: [
      { name: 'Bob', usedHint: false },
      { name: 'Carol', usedHint: true },
    ],
    me: { opened: true, attemptsUsed: 1, hintTaken: false, solved: false },
  });
  assert.ok(!/durationMs|"at"|revealedAt|hintedAt/.test(serialized(enigme)));
});

test('énigme ouverte sans essai soumis : déjà marquée comme en cours de participation', () => {
  const base = snapshot();
  const opened = buildGamesSummary(
    snapshot({
      arcade: {
        ...base.arcade,
        enigme: { ...base.arcade.enigme!, me: { opened: true, attemptsUsed: 0, hintTaken: false } },
      },
    }),
  );
  const enigme = opened.daily.find(game => game.id === 'enigme')!;
  assert.equal(enigme.joined, true);
});

test('avalanche en cours : fin affichée seulement pendant les inscriptions, pas d’horaire d’élimination', () => {
  const base = snapshot();
  const registering = buildGamesSummary(
    snapshot({
      arcade: {
        ...base.arcade,
        avalanche: { activeThreadId: '666666666666666666', players: ['alice', 'bob'], registrationEndsAt: new Date('2026-12-18T15:00:00+01:00') },
      },
    }),
  ).daily.find(game => game.id === 'avalanche')!;
  assert.equal(registering.phase, 'live');
  assert.equal(registering.endsAt, new Date('2026-12-18T15:00:00+01:00').getTime());
  assert.equal(registering.players, 2);
  assert.equal(registering.joined, true);

  const running = buildGamesSummary(
    snapshot({
      arcade: {
        ...base.arcade,
        avalanche: { activeThreadId: '666666666666666666', players: ['bob'], registrationEndsAt: new Date('2026-12-18T13:00:00+01:00') },
      },
    }),
  ).daily.find(game => game.id === 'avalanche')!;
  assert.equal(running.phase, 'live');
  assert.equal(running.endsAt, null);
  assert.equal(running.joined, false);
});

test('jeux du midi : le jeu du jour, les parties à venir, et rien de terminé n’est inventé', () => {
  const summary = buildGamesSummary(snapshot());
  assert.deepEqual(summary.daily.map(game => [game.id, game.phase]), [
    ['bingo', 'upcoming'],
    ['enigme', 'live'],
  ]);

  const idle = buildGamesSummary(snapshot({ arcade: { enigme: null, bingo: null, justePrix: null, avalanche: null } }));
  assert.deepEqual(idle.daily.map(game => [game.id, game.phase]), [['enigme', 'idle']]);
  assert.equal(idle.daily[0].thread?.url, 'https://discord.com/channels/111111111111111111/666666666666666666');
});

test('quiz : thèmes et participants, le thème choisi par le membre, jamais la question', () => {
  const quiz = buildGamesSummary(snapshot()).quiz!;
  assert.equal(quiz.live, true);
  assert.deepEqual(quiz.themes, [
    { name: 'Géographie', players: 2 },
    { name: 'Cinéma', players: 1 },
  ]);
  assert.equal(quiz.answers, 1);
  assert.deepEqual(quiz.me, { theme: 'Géographie', answered: false });

  const over = buildGamesSummary(snapshot({ now: new Date('2026-12-18T20:00:00+01:00') })).quiz!;
  assert.deepEqual({ live: over.live, themes: over.themes, me: over.me }, { live: false, themes: [], me: { theme: null, answered: false } });
});

test('paris : totaux publics et mise du membre, ouverts avant tranchés, jamais les mises des autres', () => {
  const base = snapshot();
  const closed = {
    ...base.bets[0],
    id: 'bet-closed',
    title: 'Pari tranché récent',
    status: 'closed',
    winnerIndex: 0,
    updatedAt: new Date('2026-12-18T12:00:00Z'),
  };
  const summary = buildGamesSummary(snapshot({ bets: [closed, base.bets[0]] }));
  assert.deepEqual(summary.bets.map(b => [b.id, b.status]), [
    ['bet-open', 'open'],
    ['bet-closed', 'closed'],
  ]);
  const [bet] = summary.bets;
  assert.equal(bet.pot, 400);
  assert.deepEqual(bet.mine, { option: 'Rouge', amount: 100 });
  assert.deepEqual(bet.options.map(o => [o.name, o.total, o.entries, o.odds]), [
    ['Rouge', 300, 2, 1.32],
    ['Bleu', 100, 1, 3.85],
  ]);
  assert.equal(bet.link?.url, 'https://discord.com/channels/111111111111111111/888888888888888888/121212121212121212');
  assert.ok(!serialized(bet).includes(SECRETS.hiddenBettor));
  assert.ok(!serialized(bet).includes('dave'));
});

test('stats du membre et historique récent nommés depuis la base', () => {
  const summary = buildGamesSummary(snapshot());
  assert.deepEqual(summary.recent.map(r => [r.game, r.name]), [
    ['bingo', 'Dave'],
    ['enigme', 'Bob'],
  ]);
  assert.deepEqual(summary.me.quiz, { answered: 10, correct: 7, streak: 2, bestStreak: 5, weeklyCorrect: 3 });
  assert.deepEqual(summary.me.games.find(g => g.id === 'shifumi'), { id: 'shifumi', label: 'Shifumi', emoji: '✊', wins: 2, played: 3 });
  assert.deepEqual(summary.me.games.find(g => g.id === 'enigme'), { id: 'enigme', label: 'Énigme', emoji: '🧩', wins: 1, played: 4 });
});
