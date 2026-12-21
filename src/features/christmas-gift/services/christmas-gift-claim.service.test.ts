import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChristmasGiftClaim } from '../christmas-gift.types';
import { FakeChristmasGiftGrants, MemoryChristmasGiftClaims } from '../testing/christmas-gift-fakes';
import { ChristmasGiftClaimService } from './christmas-gift-claim.service';

const GUILD = 'guild-1';
const ADA = { id: 'ada', username: 'ada' };
const CHRISTMAS_NOON = new Date('2026-12-25T11:00:00Z');

function setup(now = CHRISTMAS_NOON) {
  const claims = new MemoryChristmasGiftClaims();
  const grants = new FakeChristmasGiftGrants();
  const announced: ChristmasGiftClaim[] = [];
  const announceErrors: string[] = [];
  let failAnnounce = false;
  let clock = now;
  const service = new ChristmasGiftClaimService({
    claims,
    grants,
    announce: async claim => {
      if (failAnnounce) throw new Error('salon introuvable');
      announced.push(claim);
    },
    onAnnounceError: async error => {
      announceErrors.push((error as Error).message);
    },
    clock: () => clock,
    random: () => 0.5,
  });
  return {
    service,
    claims,
    grants,
    announced,
    announceErrors,
    failAnnouncements: () => (failAnnounce = true),
    setClock: (date: Date) => (clock = date),
  };
}

test('avant le 25 et après le 26 à minuit : rien n’est tiré ni crédité', async () => {
  const early = setup(new Date('2026-12-24T22:59:59Z'));
  assert.equal((await early.service.claim(GUILD, ADA)).kind, 'too-early');
  const late = setup(new Date('2026-12-25T23:00:00Z'));
  assert.equal((await late.service.claim(GUILD, ADA)).kind, 'ended');
  for (const { claims, grants } of [early, late]) {
    assert.equal(claims.claims.size, 0);
    assert.equal(grants.wallets.size, 0);
  }
});

test('double clic simultané : un seul cadeau tiré, crédité et annoncé', async () => {
  const { service, grants, announced, claims } = setup();
  const outcomes = await Promise.all(Array.from({ length: 6 }, () => service.claim(GUILD, ADA)));

  assert.equal(outcomes.filter(outcome => outcome.kind === 'opened').length, 1);
  assert.equal(outcomes.filter(outcome => outcome.kind === 'already-opened').length, 5);
  assert.equal(claims.claims.size, 1);

  const [claim] = claims.claims.values();
  assert.deepEqual(grants.wallet('ada'), { money: claim.rewards.money, packs: claim.rewards.packs, tickets: claim.rewards.tickets });
  assert.equal(announced.length, 1);
});

test('déjà ouvert : rappel du même lot, rien de plus', async () => {
  const { service, grants } = setup();
  const first = await service.claim(GUILD, ADA);
  const second = await service.claim(GUILD, ADA);
  assert.equal(first.kind, 'opened');
  assert.equal(second.kind, 'already-opened');
  if (first.kind !== 'opened' || second.kind !== 'already-opened') return;
  assert.deepEqual(second.claim.rewards, first.claim.rewards);
  assert.equal(grants.wallet('ada').money, first.claim.rewards.money);
});

for (const [kind, when] of [
  ['money', 'before-credit'],
  ['money', 'lost-ack'],
  ['peak-hunters', 'before-credit'],
  ['peak-hunters', 'lost-ack'],
] as const) {
  test(`livraison interrompue (${kind}, ${when}) : reprise au clic suivant, chaque crédit versé une seule fois`, async () => {
    const { service, grants, announced } = setup();
    grants.failNext = { kind, when };
    await assert.rejects(service.claim(GUILD, ADA));
    assert.equal(announced.length, 0);

    const retry = await service.claim(GUILD, ADA);
    assert.equal(retry.kind, 'already-opened');
    if (retry.kind !== 'already-opened') return;
    assert.deepEqual(grants.wallet('ada'), { money: retry.claim.rewards.money, packs: retry.claim.rewards.packs, tickets: retry.claim.rewards.tickets });
    assert.equal(announced.length, 1);
    await service.claim(GUILD, ADA);
    assert.equal(grants.wallet('ada').money, retry.claim.rewards.money);
  });
}

test('une annonce publique en échec est journalisée sans faire échouer le cadeau', async () => {
  const { service, failAnnouncements, announceErrors, grants } = setup();
  failAnnouncements();
  const outcome = await service.claim(GUILD, ADA);
  assert.equal(outcome.kind, 'opened');
  assert.deepEqual(announceErrors, ['salon introuvable']);
  assert.ok(grants.wallet('ada').money > 0);
});

test('un cadeau par membre et par année : l’année suivante en ouvre un nouveau', async () => {
  const { service, setClock } = setup();
  assert.equal((await service.claim(GUILD, ADA)).kind, 'opened');
  assert.equal((await service.claim(GUILD, { id: 'bob', username: 'bob' })).kind, 'opened');
  assert.equal(await service.openings(GUILD, 2026), 2);
  setClock(new Date('2027-12-25T11:00:00Z'));
  assert.equal((await service.claim(GUILD, ADA)).kind, 'opened');
  assert.equal(await service.openings(GUILD), 1);
});
