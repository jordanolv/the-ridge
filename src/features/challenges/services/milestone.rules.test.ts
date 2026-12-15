import { test } from 'node:test';
import assert from 'node:assert/strict';
import { awardMilestones, markAnnounced, remainingMilestones, unannounced } from './milestone.rules';
import { memberTotals } from './relay.rules';
import { DEFAULT_CONFIG, lockedChanges, parseConfig } from './challenge-config';
import type { MilestoneAward, RelayContribution, RelayMilestone } from '../challenge.types';

const milestone = (target: number, money: number): RelayMilestone => ({ target, reward: { money } });

function contribution(userId: string, day: string, target: number): RelayContribution {
  return {
    proofId: `${userId}-${day}`, userId, day, target, reviewerId: 'admin', validatedAt: new Date(`${day}T12:00:00Z`),
    reward: { amount: 25, status: 'paid', claimedAt: null, paidAt: null, error: null },
  };
}

const errorsOf = (input: Record<string, unknown>) => {
  const res = parseConfig({ title: 'R', ...input });
  return res.ok ? [] : res.errors;
};

test('paliers de récompense : saisis au dashboard, triés par cible', () => {
  const res = parseConfig({
    title: 'R',
    milestones: [{ target: '90', reward: { money: '100' } }, { target: 85, reward: { money: 50 } }],
  });
  assert.equal(res.ok, true);
  assert.deepEqual(res.ok && res.config.milestones, [milestone(85, 50), milestone(90, 100)]);
  assert.deepEqual(parseConfig({ title: 'R' }).ok && DEFAULT_CONFIG.milestones, []);
  const base = { ...DEFAULT_CONFIG, milestones: [milestone(85, 50)] };
  const kept = parseConfig({ title: 'Renommé' }, base);
  assert.deepEqual(kept.ok && kept.config.milestones, [milestone(85, 50)], 'absent = paliers actuels');
});

test('paliers de récompense : nombre, montants et cibles plafonnés côté serveur', () => {
  const six = [81, 82, 83, 84, 85, 86].map(t => milestone(t, 10));
  assert.match(errorsOf({ milestones: six }).join(), /5 au maximum/);
  assert.equal(errorsOf({ milestones: six.slice(0, 5) }).length, 0);
  assert.match(errorsOf({ milestones: [milestone(85, 0)] }).join(), /récompense : entier entre 1 et 100/);
  assert.match(errorsOf({ milestones: [milestone(85, 101)] }).join(), /récompense : entier entre 1 et 100/);
  assert.equal(errorsOf({ milestones: [milestone(85, 100)] }).length, 0);
  assert.match(errorsOf({ milestones: [milestone(85, 100), milestone(90, 100), milestone(95, 51)] }).join(), /250 au total/);
  assert.equal(errorsOf({ milestones: [milestone(85, 100), milestone(90, 100), milestone(95, 50)] }).length, 0);
  assert.match(errorsOf({ firstTarget: 80, milestones: [milestone(80, 10)] }).join(), /cible : entier entre 81/);
  assert.match(errorsOf({ firstTarget: 80, finalTarget: 90, milestones: [milestone(91, 10)] }).join(), /cible : entier entre 81 et 90/);
  assert.equal(errorsOf({ firstTarget: 80, finalTarget: 90, milestones: [milestone(90, 10)] }).length, 0);
  assert.match(errorsOf({ milestones: [milestone(85, 10), milestone(85, 20)] }).join(), /cible déjà utilisée/);
  assert.notEqual(errorsOf({ milestones: [{ target: 'abc', reward: { money: 10 } }] }).length, 0);
  assert.notEqual(errorsOf({ milestones: [{ target: 85 }] }).length, 0);
  assert.notEqual(errorsOf({ milestones: [milestone(85.5, 10)] }).length, 0);
  assert.notEqual(errorsOf({ milestones: 'beaucoup' }).length, 0);
});

test('paliers de récompense figés après publication, comparés par contenu', () => {
  const current = { ...DEFAULT_CONFIG, milestones: [milestone(85, 50)] };
  const same = { ...DEFAULT_CONFIG, milestones: [{ reward: { money: 50 }, target: 85 }] };
  assert.deepEqual(lockedChanges('published', current, same), []);
  assert.deepEqual(lockedChanges('published', current, { ...DEFAULT_CONFIG, milestones: [milestone(85, 60)] }), ['milestones']);
  assert.deepEqual(lockedChanges('published', current, { ...DEFAULT_CONFIG, milestones: [] }), ['milestones']);
  assert.deepEqual(lockedChanges('draft', current, { ...DEFAULT_CONFIG, milestones: [] }), []);
  const legacy = { ...DEFAULT_CONFIG } as Partial<typeof DEFAULT_CONFIG>;
  delete legacy.milestones;
  assert.deepEqual(lockedChanges('published', legacy as typeof DEFAULT_CONFIG, DEFAULT_CONFIG), [], 'ancien défi = sans paliers');
});

test('un palier de récompense est attribué la première fois que sa cible est atteinte, jamais deux fois', () => {
  const milestones = [milestone(82, 50), milestone(84, 100)];
  const a = contribution('alice', '2026-12-14', 80);
  const b = contribution('bob', '2026-12-15', 81);
  assert.deepEqual(awardMilestones(milestones, [], [a, b], b), [], 'cible pas encore atteinte');

  const c = contribution('carol', '2026-12-16', 82);
  const [award, ...rest] = awardMilestones(milestones, [], [a, b, c], c);
  assert.equal(rest.length, 0);
  assert.equal(award.target, 82);
  assert.equal(award.day, '2026-12-16');
  assert.equal(award.proofId, c.proofId);
  assert.equal(award.recapDay, null);
  assert.deepEqual(award.payouts.map(p => [p.userId, p.reward.amount, p.reward.status]),
    [['alice', 50, 'pending'], ['bob', 50, 'pending'], ['carol', 50, 'pending']]);

  const again = contribution('dave', '2026-12-20', 82);
  assert.deepEqual(awardMilestones(milestones, [award], [a, b, c, again], again), [], 'atteint une fois = acquis');
  assert.deepEqual(remainingMilestones(milestones, [award]), [milestone(84, 100)]);
});

test('bénéficiaires : un versement par membre, même avec plusieurs paliers validés ; deux paliers franchis d un coup', () => {
  const milestones = [milestone(82, 50), milestone(84, 100)];
  const a1 = contribution('alice', '2026-12-14', 80);
  const b = contribution('bob', '2026-12-15', 85);
  const a2 = contribution('alice', '2026-12-17', 90);
  const awards = awardMilestones(milestones, [], [a1, b, a2], a2);
  assert.deepEqual(awards.map(a => a.target), [82, 84]);
  for (const award of awards) assert.deepEqual(award.payouts.map(p => p.userId), ['alice', 'bob']);
});

test('seuls les paliers affichés par le récap posté sont marqués annoncés', () => {
  const awards = [{ target: 82, recapDay: '2026-12-15' }, { target: 84, recapDay: null }, { target: 86, recapDay: null }] as MilestoneAward[];
  assert.deepEqual(unannounced(awards).map(a => a.target), [84, 86]);
  assert.deepEqual(markAnnounced(awards, [82, 84], '2026-12-16').map(a => a.recapDay), ['2026-12-15', '2026-12-16', null]);
});

test('contributions par membre : les paliers de récompense versés comptent dans les primes', () => {
  const award = (status: 'paid' | 'pending'): MilestoneAward => ({
    target: 82, day: '2026-12-16', proofId: 'x', reachedAt: new Date(), recapDay: null,
    payouts: [{ userId: 'alice', reward: { amount: 50, status, claimedAt: null, paidAt: null, error: null } }],
  });
  const contributions = [contribution('alice', '2026-12-14', 80)];
  assert.equal(memberTotals(contributions, [award('paid')])[0].earned, 75);
  assert.equal(memberTotals(contributions, [award('pending')])[0].earned, 25);
});
