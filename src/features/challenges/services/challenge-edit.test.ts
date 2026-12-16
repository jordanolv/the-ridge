import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ChallengeConfig, ChallengeMutable, MilestoneAward, RelayMilestone } from '../challenge.types';
import { DEFAULT_CONFIG } from './challenge-config';
import { newDraft } from './challenge-record';
import { applySettingsEdit, describeSettingsChanges, settingsEditErrors } from './challenge-edit';
import { applyReset, applyValidation, lastSafeDay, missedDays, rescheduleReset, resetDue } from './relay.rules';

const milestone = (target: number, money: number): RelayMilestone => ({ target, reward: { money } });

function published(config: Partial<ChallengeConfig> = {}, validatedDays: string[] = []): ChallengeMutable {
  const settings = { ...DEFAULT_CONFIG, ...config };
  const draft = newDraft(settings);
  const state = validatedDays.reduce((s, day) => applyValidation(settings, s, day).state, draft.state);
  return { ...draft, status: 'published', state };
}

function configOf(challenge: ChallengeMutable, patch: Partial<ChallengeConfig> = {}): ChallengeConfig {
  const { status: _s, state: _st, contributions: _c, milestoneAwards: _m, recap: _r, voidedLocks: _v,
    publishLeaseUntil: _l, publishedAt: _p, closedAt: _cl, ...config } = challenge;
  return { ...config, ...patch };
}

const award = (target: number): MilestoneAward => ({
  target, day: '2026-12-14', proofId: 'p', reachedAt: new Date(), recapDay: null, payouts: [],
});

test('après publication, seuls unité, première cible et incrément restent figés', () => {
  const current = published();
  const everythingElse = configOf(current, {
    title: 'Saison 2', rules: 'Nouvelles règles', finalTarget: 120, resetAfterMissedDays: 5, playerCooldownDays: 1,
    proofKinds: ['image'], recapTime: '22:30', rewardAmount: 40, allowSelfValidation: true,
    validatorRoleId: '123456789012345678', proofOnlyThread: false, milestones: [milestone(90, 50)],
  });
  assert.deepEqual(settingsEditErrors(current, everythingElse), []);

  const frozen = settingsEditErrors(current, configOf(current, { unit: 'm', firstTarget: 90, increment: 2 }));
  assert.equal(frozen.length, 1);
  assert.match(frozen[0], /Figés depuis la publication : unité, première cible, incrément/);
  assert.deepEqual(settingsEditErrors({ ...current, status: 'draft' }, configOf(current, { firstTarget: 90 })), []);
});

test('cible finale : ajoutée, retirée ou déplacée au-dessus de la cible en cours, jamais une fois le relais terminé', () => {
  const running = published({ increment: 5 }, ['2026-12-14', '2026-12-15']);
  assert.equal(running.state.currentTarget, 90);
  assert.match(settingsEditErrors(running, configOf(running, { finalTarget: 90 })).join(), /au-dessus de la cible en cours \(90 km\/h\)/);
  assert.match(settingsEditErrors(running, configOf(running, { finalTarget: 85 })).join(), /au-dessus de la cible en cours/);
  assert.deepEqual(settingsEditErrors(running, configOf(running, { finalTarget: 91 })), []);

  const capped = published({ increment: 5, finalTarget: 88 }, ['2026-12-14', '2026-12-15']);
  assert.equal(capped.state.currentTarget, 88, 'dernier pas plafonné');
  const raised = applySettingsEdit(capped, configOf(capped, { finalTarget: 100 }), '2026-12-16');
  assert.equal(raised.state.currentTarget, 90, 'le plafond levé, la cible suit l incrément');
  assert.equal(applySettingsEdit(capped, configOf(capped, { finalTarget: null }), '2026-12-16').state.currentTarget, 90);
  assert.equal(applySettingsEdit(capped, configOf(capped, { finalTarget: 89 }), '2026-12-16').state.currentTarget, 89);

  const reset = { ...capped, state: applyReset(capped, capped.state, '2026-12-18') };
  const undo = applySettingsEdit(reset, configOf(reset, { finalTarget: 100 }), '2026-12-18').state.resetUndo;
  assert.deepEqual(undo && [undo.streak, undo.currentTarget], [2, 90], 'l état d avant la remise à zéro suit aussi');

  const done = published({ finalTarget: 80 }, ['2026-12-14']);
  assert.ok(done.state.completedDay);
  assert.match(settingsEditErrors(done, configOf(done, { finalTarget: 90 })).join(), /relais est terminé/);
  assert.match(settingsEditErrors(done, configOf(done, { finalTarget: null })).join(), /relais est terminé/);
  assert.deepEqual(settingsEditErrors(done, configOf(done, { title: 'Renommé' })), []);
});

test('paliers de récompense : ceux déjà atteints ne bougent plus, les autres se modifient au-dessus du record', () => {
  const base = published({ milestones: [milestone(82, 50), milestone(90, 50)] }, ['2026-12-14', '2026-12-15', '2026-12-16']);
  const current = { ...base, milestoneAwards: [award(82)] };
  assert.equal(current.state.recordTarget, 82);
  const edit = (milestones: RelayMilestone[]) => settingsEditErrors(current, configOf(current, { milestones }));

  assert.deepEqual(edit([{ reward: { money: 50 }, target: 82 }, milestone(90, 50)]), [], 'comparés par contenu');
  assert.match(edit([milestone(90, 50)]).join(), /82 km\/h déjà atteint : ni retiré ni modifié/);
  assert.match(edit([milestone(82, 60), milestone(90, 50)]).join(), /82 km\/h déjà atteint/);
  assert.deepEqual(edit([milestone(82, 50), milestone(90, 100)]), [], 'palier pas encore atteint : montant modifiable');
  assert.deepEqual(edit([milestone(82, 50)]), [], 'palier pas encore atteint : retirable');
  assert.deepEqual(edit([milestone(82, 50), milestone(83, 20), milestone(95, 50)]), [], 'ajout au-dessus du record');
  assert.match(edit([milestone(81, 20), milestone(82, 50), milestone(90, 50)]).join(), /81 km\/h : au-dessus du record \(82 km\/h\)/);
  assert.deepEqual(settingsEditErrors({ ...current, status: 'draft', milestoneAwards: [] }, configOf(current, { milestones: [] })), []);
});

test('remise à zéro abaissée : jamais rétroactive, jamais plus tard qu avant', () => {
  const settings = { ...DEFAULT_CONFIG, resetAfterMissedDays: 5 };
  const state = applyValidation(settings, newDraft(settings).state, '2026-12-10').state;
  assert.equal(lastSafeDay(settings, state), '2026-12-15');

  const lowered = { ...settings, resetAfterMissedDays: 2 };
  assert.equal(resetDue(lowered, state, '2026-12-13', []), true, 'compter depuis le dernier palier remettrait à zéro tout de suite');
  const rescheduled = rescheduleReset(lowered, state, 5, '2026-12-13');
  assert.equal(lastSafeDay(lowered, rescheduled), '2026-12-15', 'deux jours pleins après la modification');
  assert.equal(resetDue(lowered, rescheduled, '2026-12-13', []), false);
  assert.equal(resetDue(lowered, rescheduled, '2026-12-15', []), false);
  assert.equal(resetDue(lowered, rescheduled, '2026-12-16', []), true);
  assert.equal(missedDays(rescheduled, '2026-12-15'), 1);

  const validated = applyValidation(lowered, rescheduled, '2026-12-15');
  assert.equal(validated.resetBefore, false, 'une preuve avant la nouvelle échéance garde la série');
  assert.equal(validated.state.streak, 2);
  assert.equal(validated.state.missedDaysFrom, null, 'le palier suivant compte de nouveau depuis lui');
  assert.equal(applyValidation(lowered, state, '2026-12-15').resetBefore, true, 'sans report, la série serait perdue');

  const slightly = { ...settings, resetAfterMissedDays: 4 };
  assert.equal(lastSafeDay(slightly, rescheduleReset(slightly, state, 5, '2026-12-13')), '2026-12-15', 'baisser ne rallonge pas');
  const early = rescheduleReset(lowered, state, 5, '2026-12-10');
  assert.equal(lastSafeDay(lowered, early), '2026-12-12', 'modifiée le jour du palier : compte normal');
  assert.equal(early.missedDaysFrom, null);
});

test('remise à zéro relevée : jamais plus tôt, et revenir à la valeur d avant rend l échéance d avant', () => {
  const settings = { ...DEFAULT_CONFIG, resetAfterMissedDays: 5 };
  const state = applyValidation(settings, newDraft(settings).state, '2026-12-10').state;
  const raised = { ...settings, resetAfterMissedDays: 7 };
  const later = rescheduleReset(raised, state, 5, '2026-12-13');
  assert.equal(lastSafeDay(raised, later), '2026-12-17');
  assert.equal(later.missedDaysFrom, null);

  const lowered = { ...settings, resetAfterMissedDays: 2 };
  const down = rescheduleReset(lowered, state, 5, '2026-12-13');
  const back = rescheduleReset(settings, down, 2, '2026-12-13');
  assert.equal(lastSafeDay(settings, back), '2026-12-15');

  const idle = newDraft(settings).state;
  assert.equal(rescheduleReset(lowered, idle, 5, '2026-12-13'), idle, 'pas de série : rien à reporter');
});

test('aperçu des changements : lisible, avec la nouvelle échéance de remise à zéro', () => {
  const current = published({ resetAfterMissedDays: 5, milestones: [milestone(90, 50)] }, ['2026-12-10']);
  const next = configOf(current, {
    resetAfterMissedDays: 2, rewardAmount: 40, validatorRoleId: '123456789012345678', milestones: [milestone(95, 30)],
  });
  const lines = describeSettingsChanges(current, next, applySettingsEdit(current, next, '2026-12-13').state);
  assert.match(lines.join('\n'), /Remise à zéro : après 5 jours → 2 jours sans palier · la série tient si un palier est validé au plus tard mardi 15 décembre/);
  assert.match(lines.join('\n'), /Récompense par palier : 25 → 40 · pour les paliers validés ensuite/);
  assert.match(lines.join('\n'), /Rôle validateur : aucun → <@&123456789012345678>/);
  assert.match(lines.join('\n'), /ajouté : 95 km\/h → 30/);
  assert.match(lines.join('\n'), /retiré : 90 km\/h → 50/);
  assert.deepEqual(describeSettingsChanges(current, configOf(current), current.state), []);
});
