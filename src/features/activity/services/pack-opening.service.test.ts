import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MountainService } from '../../peak-hunters/services/mountain.service';
import type { PackOpening } from '../../peak-hunters/services/pack.service';
import { fakeClock, memoryPackOpeningStore } from '../testing/pack-opening-fakes';
import { isRequestId, PackOpeningService, publishDeadline } from './pack-opening.service';
import { reservedRecord } from './pack-opening.store';

const everest = MountainService.getById('Everest')!;

function harness(packs = 3) {
  const clock = fakeClock();
  const { store, records } = memoryPackOpeningStore();
  let stock = packs;
  let draws = 0;
  let ids = 0;
  let failure: Error | null = null;

  const service = new PackOpeningService({
    store,
    now: clock.now,
    sleep: clock.sleep,
    newOpeningId: () => `opening-${++ids}`,
    async draw(): Promise<PackOpening> {
      draws++;
      await new Promise(resolve => setTimeout(resolve, 5));
      if (failure) throw failure;
      if (stock === 0) return { ok: false, reason: 'no-pack' };
      stock--;
      return { ok: true, cards: [{ mountain: everest, rarity: 'legendary', isDuplicate: false, fragmentsGained: 0, expeditionsAwarded: 0, expeditionsSummary: '' }] };
    },
  });
  const open = (requestId: string, userId = 'alice') => service.open({ userId, guildId: 'g', tier: 'sentier', requestId });
  return { service, records, clock, open, stock: () => stock, draws: () => draws, failWith: (error: Error) => (failure = error) };
}

test('double clic avec la même clé : un seul pack dépensé, le même tirage pour les deux réponses', async () => {
  const h = harness();
  const [first, second] = await Promise.all([h.open('clic-0001'), h.open('clic-0001')]);

  assert.equal(h.draws(), 1);
  assert.equal(h.stock(), 2);
  assert.equal(first.status, 'opened');
  assert.equal(second.status, 'opened');
  if (first.status !== 'opened' || second.status !== 'opened') return;
  assert.equal(first.opening.openingId, second.opening.openingId);
  assert.deepEqual([first.replayed, second.replayed].sort(), [false, true]);
  assert.deepEqual(second.opening.cards, first.opening.cards);
});

test('renvoi réseau après une réponse perdue : la même ouverture revient, rien n’est retiré une seconde fois', async () => {
  const h = harness();
  const first = await h.open('clic-0002');
  const retry = await h.open('clic-0002');

  assert.equal(h.stock(), 2);
  assert.equal(h.draws(), 1);
  assert.equal(retry.status, 'opened');
  if (first.status === 'opened' && retry.status === 'opened') {
    assert.equal(retry.opening.openingId, first.opening.openingId);
    assert.equal(retry.replayed, true);
  }
});

test('deux clics distincts ouvrent deux packs ; la clé d’un membre ne sert pas à un autre', async () => {
  const h = harness();
  await h.open('clic-0003');
  await h.open('clic-0004');
  const bob = await h.open('clic-0003', 'bob');

  assert.equal(h.stock(), 0);
  assert.equal(bob.status, 'opened');
  if (bob.status === 'opened') assert.equal(bob.opening.userId, 'bob');
});

test('plus de pack : refus enregistré, rejoué tel quel sans nouveau tirage', async () => {
  const h = harness(0);
  assert.deepEqual(await h.open('clic-0005'), { status: 'refused', reason: 'no-pack' });
  assert.deepEqual(await h.open('clic-0005'), { status: 'refused', reason: 'no-pack' });
  assert.equal(h.draws(), 1);
});

test('un tirage qui plante est signalé comme interrompu, jamais retenté avec la même clé', async () => {
  const h = harness();
  h.failWith(new Error('mongo indisponible'));
  const original = console.error;
  console.error = () => undefined;
  try {
    assert.deepEqual(await h.open('clic-0006'), { status: 'refused', reason: 'interrupted' });
    assert.deepEqual(await h.open('clic-0006'), { status: 'refused', reason: 'interrupted' });
    assert.equal(h.draws(), 1);
  } finally {
    console.error = original;
  }
});

test('demande encore en cours : `busy` après l’attente ; réservation abandonnée par un redémarrage : interrompue', async () => {
  const h = harness();
  h.records.set('stuck', reservedRecord({ openingId: 'stuck', userId: 'alice', guildId: 'g', requestId: 'clic-bloque', tier: 'sentier', createdAt: new Date(h.clock.now()) }));

  assert.deepEqual(await h.open('clic-bloque'), { status: 'busy' });
  h.clock.advance(120_000);
  assert.deepEqual(await h.open('clic-bloque'), { status: 'refused', reason: 'interrupted' });
});

test('la clé de requête est validée', () => {
  assert.equal(isRequestId('0b5f3f3e-0d8f-4b8e-9f43-1a2b3c4d5e6f'), true);
  assert.equal(isRequestId('court'), false);
  assert.equal(isRequestId({ $ne: null }), false);
});

test('une ouverture mise en file repousse son échéance de publication, sans jamais l’avancer', async () => {
  const h = harness();
  const result = await h.open('clic-0008');
  assert.equal(result.status, 'opened');
  if (result.status !== 'opened') return;
  const id = result.opening.openingId;
  const initial = h.records.get(id)!.publishDeadlineAt!.getTime();

  await h.service.postponeReveal(id, h.clock.now());
  assert.equal(h.records.get(id)!.publishDeadlineAt!.getTime(), initial);

  const later = initial + 60_000;
  await h.service.postponeReveal(id, later);
  assert.equal(h.records.get(id)!.publishDeadlineAt!.getTime(), publishDeadline(later).getTime());
});
