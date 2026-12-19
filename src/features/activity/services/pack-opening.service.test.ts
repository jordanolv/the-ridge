import { test } from 'node:test';
import assert from 'node:assert/strict';
import { peakHuntersGateway, type PeakHuntersPackOpening, type PeakHuntersPackReceipt } from '../../../shared/peak-hunters';
import { fakeClock, memoryPackOpeningStore } from '../testing/pack-opening-fakes';
import { isRequestId, PackOpeningService, publishDeadline } from './pack-opening.service';
import { reservedRecord, type PackOpeningStore } from './pack-opening.store';
import { PackPublicationService } from './pack-publication.service';

const everest = peakHuntersGateway.mountainById('Everest')!;

function harness(packs = 3) {
  const clock = fakeClock();
  const { store: baseStore, records } = memoryPackOpeningStore();
  const receipts = new Map<string, PeakHuntersPackReceipt>();
  let stock = packs;
  let draws = 0;
  let ids = 0;
  let failure: Error | null = null;
  let commitBeforeThrow = false;
  let settleFailuresLeft = 0;
  let findCommittedError: Error | null = null;

  const receiptKey = (userId: string, requestId: string) => `${userId}:${requestId}`;

  const store: PackOpeningStore = {
    ...baseStore,
    async settle(openingId, settlement) {
      if (settleFailuresLeft > 0) {
        settleFailuresLeft--;
        throw new Error('mongo temporairement indisponible');
      }
      return baseStore.settle(openingId, settlement);
    },
  };

  const service = new PackOpeningService({
    store,
    now: clock.now,
    sleep: clock.sleep,
    newOpeningId: () => `opening-${++ids}`,
    async draw(userId, tier, meta): Promise<PeakHuntersPackOpening> {
      draws++;
      await new Promise(resolve => setTimeout(resolve, 5));
      if (failure && !commitBeforeThrow) throw failure;
      if (stock === 0) return { ok: false, reason: 'no-pack' };
      stock--;
      const card = {
        mountainId: everest.id,
        mountain: everest,
        rarity: 'legendary' as const,
        isDuplicate: false,
        fragmentsGained: 0,
        expeditionsAwarded: 0,
        expeditionsSummary: '',
      };
      receipts.set(receiptKey(userId, meta.requestId), {
        openingId: meta.openingId,
        requestId: meta.requestId,
        tier,
        cards: [
          {
            mountainId: everest.id,
            rarity: 'legendary',
            isDuplicate: false,
            fragmentsGained: 0,
            expeditionsAwarded: 0,
          },
        ],
        openedAt: new Date(clock.now()),
      });
      if (failure && commitBeforeThrow) throw failure;
      return { ok: true, cards: [card] };
    },
    async findCommitted(userId, requestId) {
      if (findCommittedError) throw findCommittedError;
      return receipts.get(receiptKey(userId, requestId)) ?? null;
    },
  });

  const open = (requestId: string, userId = 'alice') => service.open({ userId, guildId: 'g', tier: 'sentier', requestId });
  return {
    service,
    store,
    records,
    receipts,
    clock,
    open,
    stock: () => stock,
    draws: () => draws,
    failWith: (error: Error | null, opts: { afterCommit?: boolean } = {}) => {
      failure = error;
      commitBeforeThrow = opts.afterCommit ?? false;
    },
    failSettleTimes: (count: number) => (settleFailuresLeft = count),
    failLookupWith: (error: Error | null) => (findCommittedError = error),
  };
}

async function silentConsoleError<T>(work: () => Promise<T>): Promise<T> {
  const original = console.error;
  console.error = () => undefined;
  try {
    return await work();
  } finally {
    console.error = original;
  }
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

test('un tirage qui plante avant tout débit est signalé comme interrompu, jamais retenté avec la même clé', async () => {
  const h = harness();
  h.failWith(new Error('mongo indisponible'));
  await silentConsoleError(async () => {
    assert.deepEqual(await h.open('clic-0006'), { status: 'refused', reason: 'interrupted' });
    assert.deepEqual(await h.open('clic-0006'), { status: 'refused', reason: 'interrupted' });
    assert.equal(h.draws(), 1);
    assert.equal(h.stock(), 3);
  });
});

test('demande encore en cours : `busy` après l’attente ; réservation abandonnée sans débit : interrompue', async () => {
  const h = harness();
  h.records.set('stuck', reservedRecord({ openingId: 'stuck', userId: 'alice', guildId: 'g', requestId: 'clic-bloque', tier: 'sentier', createdAt: new Date(h.clock.now()) }));

  assert.deepEqual(await h.open('clic-bloque'), { status: 'busy' });
  h.clock.advance(120_000);
  assert.deepEqual(await h.open('clic-bloque'), { status: 'refused', reason: 'interrupted' });
  assert.equal(h.records.get('stuck')!.state, 'refused');
});

test('échec transitoire de settle : réessai immédiat sans rappeler draw', async () => {
  const h = harness();
  h.failSettleTimes(2);
  const result = await h.open('clic-settle-retry');

  assert.equal(result.status, 'opened');
  assert.equal(h.draws(), 1);
  assert.equal(h.stock(), 2);
  if (result.status !== 'opened') return;
  assert.equal(h.records.get(result.opening.openingId)!.state, 'opened');
  assert.equal(h.records.get(result.opening.openingId)!.cards.length, 1);
});

test('échec prolongé de settle : le rejeu, la révélation et le cron récupèrent le même tirage sans double débit', async () => {
  const h = harness();
  h.failSettleTimes(3);
  const first = await silentConsoleError(() => h.open('clic-settle-down'));

  assert.equal(first.status, 'opened');
  if (first.status !== 'opened') return;
  const id = first.opening.openingId;
  assert.equal(h.records.get(id)!.state, 'opening', 'l’enregistrement en base a échoué pendant la panne');

  // Même passé STALE_RESERVATION_MS, le reçu durable empêche de marquer l’ouverture interrompue.
  h.clock.advance(120_000);
  const replayed = await h.open('clic-settle-down');
  assert.equal(replayed.status, 'opened');
  if (replayed.status !== 'opened') return;
  assert.equal(replayed.replayed, true);
  assert.equal(replayed.opening.openingId, id);
  assert.deepEqual(replayed.opening.cards, first.opening.cards);
  assert.equal(h.draws(), 1);
  assert.equal(h.stock(), 2);
  assert.equal(h.records.get(id)!.state, 'opened');
});

test('crash après débit avant settle : find (révélation) et recoverPending (cron) réconcilient l’ouverture', async () => {
  const h = harness();
  h.failSettleTimes(3);
  const openedForReveal = await silentConsoleError(() => h.open('clic-crash-reveal'));
  assert.equal(openedForReveal.status, 'opened');
  if (openedForReveal.status !== 'opened') return;
  const revealId = openedForReveal.opening.openingId;
  assert.equal(h.records.get(revealId)!.state, 'opening');

  const found = await h.service.find(revealId);
  assert.equal(found?.state, 'opened');
  assert.equal(found?.cards[0].mountainId, everest.id);
  assert.equal(h.records.get(revealId)!.state, 'opened');

  h.failSettleTimes(3);
  const openedForCron = await silentConsoleError(() => h.open('clic-crash-cron'));
  assert.equal(openedForCron.status, 'opened');
  if (openedForCron.status !== 'opened') return;
  const cronId = openedForCron.opening.openingId;
  assert.equal(h.records.get(cronId)!.state, 'opening');

  assert.equal(await h.service.recoverPending(), 1);
  assert.equal(h.records.get(cronId)!.state, 'opened');
  assert.equal(h.records.get(cronId)!.cards[0].mountainId, everest.id);
  assert.equal(h.draws(), 2);
  assert.equal(h.stock(), 1);
});

test('coupure réseau après commit sur user_mountains : récupérée sans nouveau tirage ni refus erroné', async () => {
  const h = harness();
  h.failWith(new Error('socket closed after write'), { afterCommit: true });
  h.failLookupWith(new Error('mongo still down'));

  const first = await silentConsoleError(() => h.open('clic-drop-after-commit'));
  assert.deepEqual(first, { status: 'busy' });
  assert.equal(h.stock(), 2);
  assert.equal(h.records.get('opening-1')!.state, 'opening', 'ne marque pas refused tant que Mongo est injoignable');

  h.failLookupWith(null);
  h.failWith(null);
  const retry = await h.open('clic-drop-after-commit');
  assert.equal(retry.status, 'opened');
  if (retry.status !== 'opened') return;
  assert.equal(retry.replayed, true);
  assert.equal(retry.opening.openingId, 'opening-1');
  assert.equal(retry.opening.cards[0].mountainId, everest.id);
  assert.equal(h.draws(), 1);
  assert.equal(h.stock(), 2);
});

test('Mongo injoignable au-delà de STALE_RESERVATION_MS : le rejeu renvoie busy au lieu de marquer interrompu', async () => {
  const h = harness();
  h.records.set('en-panne', reservedRecord({ openingId: 'en-panne', userId: 'alice', guildId: 'g', requestId: 'clic-panne-db', tier: 'sentier', createdAt: new Date(h.clock.now()) }));
  h.clock.advance(120_000);
  h.failLookupWith(new Error('mongo injoignable'));

  const res = await silentConsoleError(() => h.open('clic-panne-db'));
  assert.deepEqual(res, { status: 'busy' });
  assert.equal(h.records.get('en-panne')!.state, 'opening');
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

test('reprise complète après crash avant settle : recoverPending puis sweep publient une seule fois sans second tirage', async () => {
  const h = harness();
  h.failSettleTimes(3);
  const opened = await silentConsoleError(() => h.open('clic-e2e-crash'));
  assert.equal(opened.status, 'opened');
  if (opened.status !== 'opened') return;
  const id = opened.opening.openingId;
  assert.equal(h.records.get(id)!.state, 'opening');

  const published: string[] = [];
  const publications = new PackPublicationService({
    store: h.store,
    gateway: {
      findExisting: async () => ({ status: 'absent' }),
      send: async (_channelId, opening) => {
        published.push(opening.openingId);
        return `msg-${published.length}`;
      },
    },
    channelId: async () => 'salon-packs',
    announce: () => undefined,
    report: async () => undefined,
    now: h.clock.now,
  });

  // L'utilisateur a fermé l'Activity : le cron réconcilie puis publie après l'échéance.
  assert.equal(await h.service.recoverPending(), 1);
  assert.equal(h.records.get(id)!.state, 'opened');

  h.clock.advance(120_000);
  await publications.sweep();
  await publications.sweep();

  assert.deepEqual(published, [id]);
  assert.equal(h.records.get(id)!.publishStatus, 'published');
  assert.equal(h.draws(), 1);
  assert.equal(h.stock(), 2);
});

test('commit tardif après marquage interrupted : le rejeu et find réconcilient le reçu durable sans double débit', async () => {
  const h = harness();
  const createdAt = new Date(h.clock.now());
  h.records.set('late-1', {
    ...reservedRecord({ openingId: 'late-1', userId: 'alice', guildId: 'g', requestId: 'clic-tardif-1', tier: 'sentier', createdAt }),
    state: 'refused',
    refusal: 'interrupted',
  });
  h.receipts.set('alice:clic-tardif-1', {
    openingId: 'late-1',
    requestId: 'clic-tardif-1',
    tier: 'sentier',
    cards: [{ mountainId: everest.id, rarity: 'legendary', isDuplicate: false, fragmentsGained: 0, expeditionsAwarded: 0 }],
    openedAt: createdAt,
  });

  const replayed = await h.open('clic-tardif-1');
  assert.equal(replayed.status, 'opened');
  if (replayed.status !== 'opened') return;
  assert.equal(replayed.replayed, true);
  assert.equal(replayed.opening.openingId, 'late-1');
  assert.equal(h.records.get('late-1')!.state, 'opened');
  assert.equal(h.records.get('late-1')!.refusal, null);
  assert.equal(h.draws(), 0);

  h.records.set('late-2', {
    ...reservedRecord({ openingId: 'late-2', userId: 'alice', guildId: 'g', requestId: 'clic-tardif-2', tier: 'sentier', createdAt }),
    state: 'refused',
    refusal: 'interrupted',
  });
  h.receipts.set('alice:clic-tardif-2', {
    openingId: 'late-2',
    requestId: 'clic-tardif-2',
    tier: 'sentier',
    cards: [{ mountainId: everest.id, rarity: 'legendary', isDuplicate: false, fragmentsGained: 0, expeditionsAwarded: 0 }],
    openedAt: createdAt,
  });

  const found = await h.service.find('late-2');
  assert.equal(found?.state, 'opened');
  assert.equal(found?.refusal, null);
  assert.equal(h.records.get('late-2')!.state, 'opened');
});

test('échéance repoussée sur une réservation non réglée : conservée lors de la réconciliation', async () => {
  const h = harness();
  h.failSettleTimes(3);
  const opened = await silentConsoleError(() => h.open('clic-queued-settle-fail'));
  assert.equal(opened.status, 'opened');
  if (opened.status !== 'opened') return;
  const id = opened.opening.openingId;
  assert.equal(h.records.get(id)!.state, 'opening');

  const queuedRevealAt = h.clock.now() + 90_000;
  await h.service.postponeReveal(id, queuedRevealAt);
  assert.equal(h.records.get(id)!.publishDeadlineAt!.getTime(), publishDeadline(queuedRevealAt).getTime());

  assert.equal(await h.service.recoverPending(), 1);
  assert.equal(h.records.get(id)!.state, 'opened');
  assert.equal(h.records.get(id)!.publishDeadlineAt!.getTime(), publishDeadline(queuedRevealAt).getTime());
});

test('commit tardif après marquage interrupted sans retour du joueur : recoverPending réconcilie puis sweep publie une fois', async () => {
  const h = harness();
  h.failWith(new Error('timeout avant visibilité du commit'));
  const first = await silentConsoleError(() => h.open('clic-late-cron'));
  assert.deepEqual(first, { status: 'refused', reason: 'interrupted' });
  const record = h.records.get('opening-1')!;
  assert.equal(record.state, 'refused');
  assert.equal(record.refusal, 'interrupted');
  assert.ok(record.nextRecoveryCheckAt !== null);

  // Le commit MongoDB devient visible après le marquage interrupted ; le joueur a fermé l'Activity.
  h.receipts.set('alice:clic-late-cron', {
    openingId: 'opening-1',
    requestId: 'clic-late-cron',
    tier: 'sentier',
    cards: [{ mountainId: everest.id, rarity: 'legendary', isDuplicate: false, fragmentsGained: 0, expeditionsAwarded: 0 }],
    openedAt: new Date(h.clock.now()),
  });

  assert.equal(await h.service.recoverPending(), 0, 'attend le délai avant de revérifier');
  h.clock.advance(15_000);
  assert.equal(await h.service.recoverPending(), 1);
  assert.equal(record.state, 'opened');
  assert.equal(record.refusal, null);
  assert.equal(record.nextRecoveryCheckAt, null);

  const published: string[] = [];
  const publications = new PackPublicationService({
    store: h.store,
    gateway: {
      findExisting: async () => ({ status: 'absent' }),
      send: async (_channelId, opening) => {
        published.push(opening.openingId);
        return 'msg-late';
      },
    },
    channelId: async () => 'salon-packs',
    announce: () => undefined,
    report: async () => undefined,
    now: h.clock.now,
  });

  h.clock.advance(120_000);
  await publications.sweep();
  assert.deepEqual(published, ['opening-1']);
  assert.equal(record.publishStatus, 'published');
});

test('réservation réellement interrompue sans reçu : recoverPending cesse les vérifications après le plafond', async () => {
  const h = harness();
  h.failWith(new Error('panne avant commit'));
  await silentConsoleError(() => h.open('clic-vraiment-interrompu'));
  const record = h.records.get('opening-1')!;
  assert.equal(record.state, 'refused');

  for (let i = 0; i < 6; i++) {
    h.clock.advance(600_000);
    assert.equal(await h.service.recoverPending(), 0);
  }
  assert.equal(record.recoveryChecks, 5);
  assert.equal(record.nextRecoveryCheckAt, null);
});
