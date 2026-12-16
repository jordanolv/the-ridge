import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  applyReset,
  applyValidation,
  closureFor,
  dayDiff,
  finalPlan,
  initialState,
  memberTotals,
  parisDay,
  parisMinuteOfDay,
  publicationOrder,
  resetDue,
  targetForStreak,
} from './relay.rules';
import { parseConfig, lockedChanges, DEFAULT_CONFIG } from './challenge-config';
import type { RelayContribution, RelaySettings, RelayState } from '../challenge.types';

const SETTINGS: RelaySettings = { firstTarget: 80, finalTarget: null, increment: 1, resetAfterMissedDays: 2, playerCooldownDays: 3 };

function contribution(userId: string, day: string, target: number, status: RelayContribution['reward']['status'] = 'paid'): RelayContribution {
  return {
    proofId: `${userId}-${day}`, userId, day, target, reviewerId: 'admin', validatedAt: new Date(),
    reward: { amount: 25, status, claimedAt: null, paidAt: null, error: null },
  };
}

test('le jour d une preuve est celui de Paris, pas celui d UTC', () => {
  assert.equal(parisDay(new Date('2026-12-15T22:59:00Z')), '2026-12-15');
  assert.equal(parisDay(new Date('2026-12-15T23:01:00Z')), '2026-12-16');
  assert.equal(parisDay(new Date('2026-07-15T22:01:00Z')), '2026-07-16');
  assert.equal(parisMinuteOfDay(new Date('2026-12-15T20:00:00Z')), 21 * 60);
});

test('les écarts de jours traversent les mois et le changement d heure', () => {
  assert.equal(dayDiff('2026-03-30', '2026-03-28'), 2);
  assert.equal(dayDiff('2027-01-01', '2026-12-31'), 1);
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
});

test('chaque palier validé fait monter la cible de l incrément et le record suit', () => {
  let state = initialState(SETTINGS);
  assert.equal(state.currentTarget, 80);
  const first = applyValidation(SETTINGS, state, '2026-12-15');
  assert.equal(first.target, 80);
  state = first.state;
  const second = applyValidation(SETTINGS, state, '2026-12-16');
  assert.equal(second.target, 81);
  assert.deepEqual(
    { target: second.state.currentTarget, streak: second.state.streak, record: second.state.recordTarget, recordDay: second.state.recordDay },
    { target: 82, streak: 2, record: 81, recordDay: '2026-12-16' },
  );
});

test('un seul palier par jour : les autres preuves du jour sont closes', () => {
  const state = applyValidation(SETTINGS, initialState(SETTINGS), '2026-12-15').state;
  assert.deepEqual(closureFor(SETTINGS, state, [], { userId: 'b', day: '2026-12-15' }), { status: 'superseded', reason: 'day-done' });
  assert.equal(closureFor(SETTINGS, state, [], { userId: 'b', day: '2026-12-16' }), null);
});

test('délai par joueur : validé à J1, éligible à J4 seulement', () => {
  const state = applyValidation(SETTINGS, initialState(SETTINGS), '2026-12-15').state;
  const contributions = [contribution('a', '2026-12-15', 80)];
  assert.deepEqual(closureFor(SETTINGS, state, contributions, { userId: 'a', day: '2026-12-16' }),
    { status: 'ineligible', reason: 'cooldown', eligibleFrom: '2026-12-18' });
  assert.equal(closureFor(SETTINGS, state, contributions, { userId: 'a', day: '2026-12-17' })?.status, 'ineligible');
  assert.equal(closureFor(SETTINGS, state, contributions, { userId: 'a', day: '2026-12-18' }), null);
});

test('remise à zéro après deux jours entiers sans palier, record conservé', () => {
  let state = initialState(SETTINGS);
  for (const day of ['2026-12-10', '2026-12-11', '2026-12-12']) state = applyValidation(SETTINGS, state, day).state;
  assert.equal(state.recordTarget, 82);

  assert.equal(resetDue(SETTINGS, state, '2026-12-14', []), false, 'un seul jour manqué');
  assert.equal(resetDue(SETTINGS, state, '2026-12-15', []), true, 'le 13 et le 14 manqués');
  assert.equal(resetDue(SETTINGS, state, '2026-12-15', ['2026-12-14']), false, 'une preuve en attente peut sauver la série');
  assert.equal(resetDue(SETTINGS, state, '2026-12-15', ['2026-12-15']), true, 'une preuve du jour ne sauve pas les jours passés');

  const reset = applyReset(SETTINGS, state, '2026-12-15');
  assert.deepEqual(
    { streak: reset.streak, target: reset.currentTarget, record: reset.recordTarget, recordStreak: reset.recordStreak },
    { streak: 0, target: 80, record: 82, recordStreak: 3 },
  );
  assert.equal(resetDue(SETTINGS, reset, '2026-12-20', []), false, 'pas de remise à zéro d une série vide');
  assert.equal(closureFor(SETTINGS, reset, [], { userId: 'z', day: '2026-12-14' }), null, 'preuve d un jour manqué arrivée en retard : examinable');

  const rescued = applyValidation(SETTINGS, reset, '2026-12-14');
  assert.deepEqual(
    { target: rescued.target, streak: rescued.state.streak, lastResetDay: rescued.state.lastResetDay, undo: rescued.state.resetUndo },
    { target: 83, streak: 4, lastResetDay: null, undo: null },
    'la remise à zéro s annule et la série reprend',
  );
  const after = applyValidation(SETTINGS, reset, '2026-12-15').state;
  assert.equal(after.resetUndo, null);
  assert.deepEqual(closureFor(SETTINGS, after, [], { userId: 'z', day: '2026-12-14' }), { status: 'superseded', reason: 'day-done' });
  const legacy = { ...reset, resetUndo: null };
  assert.deepEqual(closureFor(SETTINGS, legacy, [], { userId: 'z', day: '2026-12-14' }), { status: 'superseded', reason: 'reset' });
});

test('une validation tardive après deux jours manqués repart de la première cible', () => {
  let state = applyValidation(SETTINGS, initialState(SETTINGS), '2026-12-10').state;
  state = applyValidation(SETTINGS, state, '2026-12-11').state;
  const late = applyValidation(SETTINGS, state, '2026-12-14');
  assert.equal(late.resetBefore, true);
  assert.equal(late.target, 80);
  assert.equal(late.state.recordTarget, 81);
  const saved = applyValidation(SETTINGS, state, '2026-12-13');
  assert.equal(saved.resetBefore, false);
  assert.equal(saved.target, 82);
});

test('ordre de publication : horodatage puis snowflake', () => {
  const at = new Date('2026-12-15T10:00:00Z');
  const proofs = [
    { postedAt: at, messageId: '1300000000000000002' },
    { postedAt: new Date('2026-12-15T09:00:00Z'), messageId: '1300000000000000009' },
    { postedAt: at, messageId: '1300000000000000001' },
  ];
  assert.deepEqual([...proofs].sort(publicationOrder).map(p => p.messageId),
    ['1300000000000000009', '1300000000000000001', '1300000000000000002']);
});

test('contributions cumulées par membre, primes versées seulement', () => {
  const totals = memberTotals([
    contribution('a', '2026-12-10', 80),
    contribution('b', '2026-12-11', 81),
    contribution('a', '2026-12-13', 82, 'pending'),
  ]);
  assert.deepEqual(totals, [
    { userId: 'a', tiers: 2, earned: 25 },
    { userId: 'b', tiers: 1, earned: 25 },
  ]);
});

test('la config refuse une prime hors bande et une heure invalide', () => {
  const ok = parseConfig({ title: 'Vitesse', rules: 'Radar uniquement' });
  assert.equal(ok.ok, true);
  const bad = parseConfig({ title: '', rewardAmount: 500, recapTime: '25:00', proofKinds: [] });
  assert.equal(bad.ok, false);
  assert.equal(bad.ok === false && bad.errors.length, 4);
});

test('unité, première cible et incrément sont figés après publication, le reste non', () => {
  const next = {
    ...DEFAULT_CONFIG, firstTarget: 90, rewardAmount: 30, finalTarget: 120, resetAfterMissedDays: 5,
    playerCooldownDays: 1, allowSelfValidation: true, milestones: [{ target: 95, reward: { money: 10 } }],
  };
  assert.deepEqual(lockedChanges('draft', DEFAULT_CONFIG, next), []);
  assert.deepEqual(lockedChanges('published', DEFAULT_CONFIG, next), ['firstTarget']);
  assert.deepEqual(lockedChanges('published', DEFAULT_CONFIG, { ...DEFAULT_CONFIG, unit: 'm', increment: 2 }), ['unit', 'increment']);
});

test('cible finale : le dernier pas est plafonné pour tomber pile dessus', () => {
  const settings = { ...SETTINGS, firstTarget: 80, increment: 3, finalTarget: 90 };
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(n => targetForStreak(settings, n)), [80, 83, 86, 89, 90, 90]);
  assert.deepEqual(finalPlan(settings), { tiers: 5, lastStep: 1 });
  assert.deepEqual(finalPlan({ ...settings, finalTarget: 89 }), { tiers: 4, lastStep: 3 }, 'pas exact : rien à plafonner');
  assert.deepEqual(finalPlan({ ...settings, finalTarget: 80 }), { tiers: 1, lastStep: 0 });
  assert.equal(finalPlan(SETTINGS), null);
});

test('cible finale validée : relais terminé, record gardé, plus aucun palier ni remise à zéro', () => {
  const settings = { ...SETTINGS, increment: 3, finalTarget: 85 };
  let state = initialState(settings);
  for (const day of ['2026-12-14', '2026-12-15']) state = applyValidation(settings, state, day).state;
  assert.equal(state.currentTarget, 85);
  assert.equal(state.completedDay, null);

  const last = applyValidation(settings, state, '2026-12-16');
  assert.equal(last.target, 85);
  assert.equal(last.state.completedDay, '2026-12-16');
  assert.equal(last.state.recordTarget, 85);
  assert.equal(last.state.recordStreak, 3);

  const done = last.state;
  assert.deepEqual(closureFor(settings, done, [], { userId: 'zoe', day: '2026-12-17' }), { status: 'superseded', reason: 'completed' });
  assert.deepEqual(closureFor(settings, done, [], { userId: 'zoe', day: '2026-12-16' }), { status: 'superseded', reason: 'completed' });
  assert.equal(resetDue(settings, done, '2026-12-25', []), false, 'jamais de remise à zéro après la fin');
});

test('cible finale égale à la première : le premier palier termine le relais', () => {
  const settings = { ...SETTINGS, finalTarget: 80 };
  const outcome = applyValidation(settings, initialState(settings), '2026-12-14');
  assert.equal(outcome.target, 80);
  assert.equal(outcome.state.completedDay, '2026-12-14');
});

test('ancienne configuration sans cible finale : aucun plafond', () => {
  const legacy = { firstTarget: 80, increment: 1, resetAfterMissedDays: 2, playerCooldownDays: 3 } as RelaySettings;
  assert.equal(targetForStreak(legacy, 500), 580);
  assert.equal(finalPlan(legacy), null);
  const { completedDay: _absent, ...legacyState } = initialState(legacy);
  const state = applyValidation(legacy, legacyState as RelayState, '2026-12-14').state;
  assert.equal(state.completedDay, null);
  assert.equal(closureFor(legacy, state, [], { userId: 'zoe', day: '2026-12-15' }), null);
});

test('la config : cible finale vide = illimitée, sinon entière et au moins égale à la première', () => {
  const empty = parseConfig({ title: 'R', finalTarget: '' });
  assert.equal(empty.ok === true && empty.config.finalTarget, null);
  const blank = parseConfig({ title: 'R', finalTarget: '   ' });
  assert.equal(blank.ok === true && blank.config.finalTarget, null);
  const equal = parseConfig({ title: 'R', firstTarget: 80, finalTarget: '80' });
  assert.equal(equal.ok === true && equal.config.finalTarget, 80);
  const below = parseConfig({ title: 'R', firstTarget: 80, finalTarget: 79 });
  assert.equal(below.ok, false);
  assert.match(below.ok === false ? below.errors.join() : '', /au moins égale à la première cible/);
  assert.equal(parseConfig({ title: 'R', finalTarget: 90.5 }).ok, false);
  assert.equal(parseConfig({ title: 'R', finalTarget: 'abc' }).ok, false);
  assert.equal(parseConfig({ title: 'R', finalTarget: 2_000_000 }).ok, false);

  const legacy = { ...DEFAULT_CONFIG } as Partial<typeof DEFAULT_CONFIG>;
  delete legacy.finalTarget;
  const kept = parseConfig({ title: 'R' }, legacy as typeof DEFAULT_CONFIG);
  assert.equal(kept.ok === true && kept.config.finalTarget, null, 'ancienne config sans le champ : sans plafond');
  assert.deepEqual(lockedChanges('published', legacy as typeof DEFAULT_CONFIG, { ...DEFAULT_CONFIG, finalTarget: null }), []);
});
