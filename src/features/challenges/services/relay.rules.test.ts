import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  applyReset,
  applyValidation,
  closureFor,
  dayDiff,
  initialState,
  memberTotals,
  parisDay,
  parisMinuteOfDay,
  publicationOrder,
  resetDue,
} from './relay.rules';
import { parseConfig, lockedChanges, DEFAULT_CONFIG } from './challenge-config';
import type { RelayContribution, RelaySettings } from '../challenge.types';

const SETTINGS: RelaySettings = { firstTarget: 80, increment: 1, resetAfterMissedDays: 2, playerCooldownDays: 3 };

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
  assert.deepEqual(closureFor(SETTINGS, reset, [], { userId: 'z', day: '2026-12-14' }), { status: 'superseded', reason: 'reset' });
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

test('les réglages qui décident de l état sont figés après publication', () => {
  const next = { ...DEFAULT_CONFIG, firstTarget: 90, rewardAmount: 30 };
  assert.deepEqual(lockedChanges('draft', DEFAULT_CONFIG, next), []);
  assert.deepEqual(lockedChanges('published', DEFAULT_CONFIG, next), ['firstTarget']);
});
