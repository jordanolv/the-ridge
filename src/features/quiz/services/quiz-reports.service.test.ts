import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catchUpReceipt, type ReportedQuestion } from './quiz-reports.service';
import { fakeQuizReportsService, quizReportsWorld, type FakePlayer, type QuizReportsWorld } from '../testing/quiz-reports-fakes';
import type { NewQuizParticipation } from '../quiz-reports.types';

const GUILD = 'guild-1';
const QUESTION_ID = 'bank:capitale-australie';
const CHOICES = ['Sydney', 'Canberra', 'Melbourne', 'Perth'];

const reported = (sessionId = 's-1', dateKey = '2026-12-20'): ReportedQuestion => ({
  sessionId,
  dateKey,
  questionId: QUESTION_ID,
  snapshot: { question: 'Capitale de l’Australie ?', choices: CHOICES, answer: 0, theme: '🌍 Géographie', subtheme: null },
});

function player(world: QuizReportsWorld, userId: string, values: Partial<FakePlayer>): void {
  world.players.set(userId, { streak: 0, bestStreak: 0, lastCorrectAt: null, lastAnsweredAt: null, weeklyResetAt: null, totalCorrect: 0, weeklyCorrect: 0, receipts: [], ...values });
}

function answer(world: QuizReportsWorld, values: Partial<NewQuizParticipation> & Pick<NewQuizParticipation, 'userId' | 'choiceText'>): void {
  world.participations.push({
    id: `p-${world.participations.length + 1}`,
    sessionId: 's-1',
    dateKey: '2026-12-20',
    questionId: QUESTION_ID,
    choiceIndex: CHOICES.indexOf(values.choiceText),
    isCorrect: values.choiceText === 'Sydney',
    isFirst: false,
    previousStreak: 0,
    answeredAt: new Date('2026-12-20T12:05:00Z'),
    catchUp: null,
    milestoneTiers: null,
    milestoneCompletedAt: null,
    ...values,
  });
}

function seedSession(world: QuizReportsWorld): void {
  player(world, 'ada', { streak: 6, bestStreak: 6, lastCorrectAt: new Date('2026-12-20T12:01:00Z'), totalCorrect: 30 });
  answer(world, { userId: 'ada', choiceText: 'Sydney', isFirst: true, previousStreak: 5, answeredAt: new Date('2026-12-20T12:01:00Z') });

  player(world, 'bob', { streak: 0, bestStreak: 5, lastCorrectAt: new Date('2026-12-19T12:00:00Z'), totalCorrect: 10 });
  answer(world, { userId: 'bob', choiceText: 'Canberra', previousStreak: 4, answeredAt: new Date('2026-12-20T12:05:00Z') });

  player(world, 'cleo', { streak: 1, bestStreak: 3, lastCorrectAt: new Date('2026-12-21T12:10:00Z'), totalCorrect: 4 });
  answer(world, { userId: 'cleo', choiceText: 'Canberra', previousStreak: 2, answeredAt: new Date('2026-12-20T12:09:00Z') });
  answer(world, { userId: 'cleo', choiceText: 'Sydney', sessionId: 's-2', dateKey: '2026-12-21', questionId: 'bank:autre', isCorrect: true });

  player(world, 'dan', { streak: 0, bestStreak: 2, lastCorrectAt: null, totalCorrect: 1 });
  answer(world, { userId: 'dan', choiceText: 'Melbourne', previousStreak: 1, answeredAt: new Date('2026-12-20T12:07:00Z') });
}

const ticketsOf = (world: QuizReportsWorld, userId: string) =>
  [...(world.credits.get(userId)?.values() ?? [])].reduce((sum, tickets) => sum + Object.values(tickets).reduce((a, b) => a + b, 0), 0);

test('signalement : enregistré une fois par joueur, question et session, puis regroupé côté Admin', async () => {
  const { world, service } = fakeQuizReportsService();

  assert.equal(await service.report(GUILD, reported(), 'bob', '  La capitale est Canberra  '), 'created');
  assert.equal(await service.alreadyReported(GUILD, 's-1', QUESTION_ID, 'bob'), true);
  assert.equal(await service.report(GUILD, reported(), 'bob', 'encore'), 'duplicate');
  assert.equal(await service.report(GUILD, reported(), 'ada', ''), 'created');
  assert.equal(await service.report(GUILD, reported('s-9', '2026-12-28'), 'bob', 'x'.repeat(500)), 'created');

  assert.equal(world.reports.length, 3);
  assert.equal(world.reports[0]!.reason, 'La capitale est Canberra');
  assert.equal(world.reports[1]!.reason, null);
  assert.equal(world.reports[2]!.reason!.length, 300);

  const view = await service.view(GUILD);
  assert.equal(view.openCount, 3);
  assert.equal(view.groups.length, 1);
  const [group] = view.groups;
  assert.equal(group!.reportCount, 3);
  assert.deepEqual(group!.choices, CHOICES);
  assert.equal(group!.answer, 0);
  assert.deepEqual(group!.sessions, ['2026-12-20', '2026-12-28']);
  assert.ok(group!.reports.some(r => r.reporterName === 'Ada'));
  assert.equal((await service.view('autre-serveur')).openCount, 0);
});

test('désactivation : persistée, signalements clos, et ignorer ne touche ni la question ni les scores', async () => {
  const { world, service } = fakeQuizReportsService();
  await service.report(GUILD, reported(), 'bob', null);

  const ignored = await service.ignore(GUILD, QUESTION_ID, 'admin');
  assert.equal(ignored.ok && ignored.data.closed, 1);
  assert.equal(world.overrides.size, 0);

  await service.report(GUILD, reported('s-2', '2026-12-21'), 'bob', null);
  const disabled = await service.disable(GUILD, QUESTION_ID, 'admin');
  assert.ok(disabled.ok);
  assert.equal(disabled.data.view.openCount, 0);
  assert.equal(world.overrides.get(QUESTION_ID)?.disabled, true);
  assert.deepEqual(world.reports.map(r => r.status), ['ignored', 'disabled']);

  assert.equal((await service.disable(GUILD, QUESTION_ID, 'admin')).ok, false);
});

test('correction + rattrapage : crédite et restaure la série une seule fois, sans toucher aux autres joueurs', async () => {
  const { world, service } = fakeQuizReportsService();
  seedSession(world);
  await service.report(GUILD, reported(), 'bob', 'La capitale est Canberra');
  const adaBefore = structuredClone(world.players.get('ada'));
  const danBefore = structuredClone(world.players.get('dan'));

  const view = await service.view(GUILD);
  assert.deepEqual(view.groups[0]!.votes, [1, 2, 1, 0]);

  assert.equal((await service.correct(GUILD, QUESTION_ID, 'Brisbane', true, 'admin')).ok, false);

  const result = await service.correct(GUILD, QUESTION_ID, 'Canberra', true, 'admin');
  assert.ok(result.ok);
  assert.deepEqual(result.data.catchUp, { participants: 2, credited: 2, streaksRestored: 2, alreadyCredited: 0, failed: 0 });
  assert.equal(result.data.view.openCount, 0);
  assert.equal(world.overrides.get(QUESTION_ID)?.correctChoiceText, 'Canberra');
  assert.deepEqual(world.appliedCorrections, [{ questionId: QUESTION_ID, choiceText: 'Canberra' }]);

  assert.equal(ticketsOf(world, 'bob'), 4, 'premier sur la bonne réponse + palier de série 5');
  assert.equal(world.players.get('bob')!.streak, 5);
  assert.equal(world.players.get('bob')!.bestStreak, 5);
  assert.equal(world.players.get('bob')!.totalCorrect, 11);

  assert.equal(ticketsOf(world, 'cleo'), 2);
  assert.equal(world.players.get('cleo')!.streak, 4, 'la série 2 + le jour rattrapé + la bonne réponse du lendemain');
  assert.equal(world.players.get('cleo')!.bestStreak, 4);

  assert.deepEqual(world.players.get('ada'), adaBefore);
  assert.deepEqual(world.players.get('dan'), danBefore);
  assert.equal(world.credits.has('ada'), false);
  assert.equal(world.credits.has('dan'), false);

  const bobAfter = structuredClone(world.players.get('bob'));
  const rerun = await service.catchUp(['s-1'], QUESTION_ID, 'Canberra');
  assert.deepEqual(rerun, { participants: 2, credited: 0, streaksRestored: 0, alreadyCredited: 2, failed: 0 });
  assert.equal(ticketsOf(world, 'bob'), 4);
  assert.deepEqual(world.players.get('bob'), bobAfter);
});

test('rattrapage interrompu : signalements gardés ouverts, la reprise ne verse rien deux fois', async () => {
  const { world, service } = fakeQuizReportsService();
  seedSession(world);
  await service.report(GUILD, reported(), 'bob', null);
  world.failCreditFor.add('cleo');

  const failed = await service.correct(GUILD, QUESTION_ID, 'Canberra', true, 'admin');
  assert.equal(failed.ok, false);
  assert.equal((await service.view(GUILD)).openCount, 1);
  assert.equal(ticketsOf(world, 'bob'), 4);
  const cleoPlan = world.participations.find(p => p.userId === 'cleo' && p.sessionId === 's-1')!.catchUp;
  assert.ok(cleoPlan && !cleoPlan.completedAt, 'le lot de cleo est figé avant le versement');

  world.players.get('bob')!.receipts = [];
  world.participations.find(p => p.userId === 'bob')!.catchUp!.completedAt = null;
  world.failCreditFor.clear();

  const resumed = await service.correct(GUILD, QUESTION_ID, 'Canberra', true, 'admin');
  assert.ok(resumed.ok);
  assert.equal(ticketsOf(world, 'bob'), 4, 'le reçu du versement bloque le second crédit');
  assert.equal(world.credits.get('bob')!.has(catchUpReceipt({ sessionId: 's-1', userId: 'bob' })), true);
  assert.equal(ticketsOf(world, 'cleo'), 2);
  assert.equal(world.players.get('cleo')!.streak, 4);
});

test('correction sans rattrapage : la bonne réponse change, aucun joueur crédité', async () => {
  const { world, service } = fakeQuizReportsService();
  seedSession(world);
  await service.report(GUILD, reported(), 'bob', null);

  const result = await service.correct(GUILD, QUESTION_ID, 'Canberra', false, 'admin');
  assert.ok(result.ok);
  assert.equal(result.data.catchUp, null);
  assert.equal(world.overrides.get(QUESTION_ID)?.correctChoiceText, 'Canberra');
  assert.equal(world.credits.size, 0);
  assert.equal(world.players.get('bob')!.streak, 0);
});

test('rattrapage : une réponse plus récente, même pas encore archivée, empêche de ressusciter la série', async () => {
  const { world, service } = fakeQuizReportsService();
  seedSession(world);
  world.players.get('bob')!.lastAnsweredAt = new Date('2026-12-21T12:30:00Z');
  await service.report(GUILD, reported(), 'bob', null);

  const result = await service.correct(GUILD, QUESTION_ID, 'Canberra', true, 'admin');
  assert.ok(result.ok);
  assert.equal(ticketsOf(world, 'bob'), 4, 'la récompense du jour rattrapé reste due');
  assert.equal(world.players.get('bob')!.streak, 0);
  assert.equal(world.players.get('bob')!.bestStreak, 5);
});

function consecutiveWrongDays(world: QuizReportsWorld): void {
  player(world, 'eve', { streak: 0, bestStreak: 3, lastCorrectAt: new Date('2026-12-17T12:00:00Z') });
  for (const [sessionId, dateKey, questionId, previousStreak] of [
    ['s-a', '2026-12-18', 'bank:q-a', 3],
    ['s-b', '2026-12-19', 'bank:q-b', 0],
  ] as const) {
    world.sessions.push({ sessionId, dateKey, questions: [{ id: questionId, question: '?', choices: CHOICES, answer: 0 }] });
    answer(world, { userId: 'eve', choiceText: 'Canberra', sessionId, dateKey, questionId, previousStreak, answeredAt: new Date(`${dateKey}T12:00:00Z`) });
  }
}

test('rattrapages de jours consécutifs : même série recollée quel que soit l’ordre des corrections', async () => {
  for (const order of [['s-a', 's-b'], ['s-b', 's-a']]) {
    const { world, service } = fakeQuizReportsService();
    consecutiveWrongDays(world);
    for (const sessionId of order) {
      const questionId = sessionId === 's-a' ? 'bank:q-a' : 'bank:q-b';
      assert.ok((await service.correct(GUILD, questionId, 'Canberra', true, 'admin', sessionId)).ok);
    }
    assert.equal(world.players.get('eve')!.streak, 5, `ordre ${order.join(' → ')}`);
    assert.equal(world.players.get('eve')!.bestStreak, 5);
    assert.equal(ticketsOf(world, 'eve'), 7, `palier du 5e jour versé une fois (${order.join(' → ')})`);
  }
});

test('rattrapages séparés par une bonne réponse : la chaîne traverse le jour correct, dans les deux ordres', async () => {
  for (const order of [['s-a', 's-c'], ['s-c', 's-a']]) {
    const { world, service } = fakeQuizReportsService();
    player(world, 'eve', { streak: 0, bestStreak: 3, lastCorrectAt: new Date('2026-12-18T12:00:00Z') });
    const days = [
      ['s-a', '2026-12-17', 'bank:q-a', 'Canberra', 3],
      ['s-b', '2026-12-18', 'bank:q-b', 'Sydney', 0],
      ['s-c', '2026-12-19', 'bank:q-c', 'Canberra', 1],
    ] as const;
    for (const [sessionId, dateKey, questionId, choiceText, previousStreak] of days) {
      world.sessions.push({ sessionId, dateKey, questions: [{ id: questionId, question: '?', choices: CHOICES, answer: 0 }] });
      answer(world, { userId: 'eve', choiceText, sessionId, dateKey, questionId, previousStreak, answeredAt: new Date(`${dateKey}T12:00:00Z`) });
    }
    for (const sessionId of order) {
      const questionId = sessionId === 's-a' ? 'bank:q-a' : 'bank:q-c';
      assert.ok((await service.correct(GUILD, questionId, 'Canberra', true, 'admin', sessionId)).ok);
    }
    assert.equal(world.players.get('eve')!.streak, 6, `ordre ${order.join(' → ')}`);
  }
});

test('compteur hebdo : une réponse antérieure à la remise à zéro effective n’est pas recomptée', async () => {
  const { world, service } = fakeQuizReportsService(quizReportsWorld(new Date('2026-12-20T19:00:00Z')));
  seedSession(world);
  world.weeklyResetAt = new Date('2026-12-20T18:00:00Z');
  await service.report(GUILD, reported(), 'bob', null);
  assert.ok((await service.correct(GUILD, QUESTION_ID, 'Canberra', true, 'admin')).ok);
  assert.equal(world.players.get('bob')!.weeklyCorrect, 0);
});

test('compteur hebdo : la remise à zéro inscrite sur le joueur prime sur la borne globale', async () => {
  const { world, service } = fakeQuizReportsService(quizReportsWorld(new Date('2026-12-20T19:00:00Z')));
  seedSession(world);
  world.players.get('bob')!.weeklyResetAt = new Date('2026-12-20T18:00:00Z');
  await service.report(GUILD, reported(), 'bob', null);
  assert.ok((await service.correct(GUILD, QUESTION_ID, 'Canberra', true, 'admin')).ok);
  assert.equal(world.players.get('bob')!.weeklyCorrect, 0);
  assert.equal(world.players.get('cleo')!.weeklyCorrect, 1);
});

test('rattrapages simultanés de jours consécutifs : le second attend le premier et recolle la série', async () => {
  const { world, service } = fakeQuizReportsService();
  consecutiveWrongDays(world);
  const results = await Promise.all([
    service.correct(GUILD, 'bank:q-a', 'Canberra', true, 'admin-1', 's-a'),
    service.correct(GUILD, 'bank:q-b', 'Canberra', true, 'admin-2', 's-b'),
  ]);
  assert.ok(results.every(result => result.ok));
  assert.equal(world.players.get('eve')!.streak, 5);
  assert.equal(ticketsOf(world, 'eve'), 7);
});

test('palier d’un jour resté correct : versé une fois quand le rattrapage de la veille le fait atteindre', async () => {
  const { world, service } = fakeQuizReportsService();
  player(world, 'eve', { streak: 1, bestStreak: 3, lastCorrectAt: new Date('2026-12-19T12:00:00Z') });
  for (const [sessionId, dateKey, questionId, choiceText, previousStreak] of [
    ['s-a', '2026-12-18', 'bank:q-a', 'Canberra', 3],
    ['s-b', '2026-12-19', 'bank:q-b', 'Sydney', 0],
  ] as const) {
    world.sessions.push({ sessionId, dateKey, questions: [{ id: questionId, question: '?', choices: CHOICES, answer: 0 }] });
    answer(world, { userId: 'eve', choiceText, sessionId, dateKey, questionId, previousStreak, answeredAt: new Date(`${dateKey}T12:00:00Z`) });
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.ok((await service.correct(GUILD, 'bank:q-a', 'Canberra', true, 'admin', 's-a')).ok);
  }
  assert.equal(world.players.get('eve')!.streak, 5);
  assert.equal(world.credits.get('eve')?.has('quiz-palier:s-b:eve'), true);
  assert.equal(ticketsOf(world, 'eve'), 4);
});

test('bonus du premier : réservé dès que son lot est figé, même si son versement échoue', async () => {
  const { world, service } = fakeQuizReportsService();
  seedSession(world);
  await service.report(GUILD, reported(), 'bob', null);
  world.failCreditFor.add('bob');
  assert.equal((await service.correct(GUILD, QUESTION_ID, 'Canberra', true, 'admin')).ok, false);
  assert.equal(ticketsOf(world, 'cleo'), 2);

  world.failCreditFor.clear();
  assert.ok((await service.correct(GUILD, QUESTION_ID, 'Canberra', true, 'admin')).ok);
  assert.equal(ticketsOf(world, 'bob'), 4);
  assert.equal(ticketsOf(world, 'cleo'), 2);
});
