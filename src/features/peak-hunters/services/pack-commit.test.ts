import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MountainService } from './mountain.service';
import {
  buildPackCommitFilter,
  buildPackCommitUpdate,
  commitPackOpeningWith,
  MAX_PACK_OPENING_RECEIPTS,
  planPackCommit,
  type PackCommitUserDoc,
} from './pack-commit';

const everest = MountainService.getById('Everest')!;
const fuji = MountainService.getById('Mont_Fuji')!;
const vesuve = MountainService.getById('V%C3%A9suve')!;

test('commit atomique : débite le pack, débloque les sommets, convertit les doublons et enregistre le reçu en une écriture', async () => {
  const doc: PackCommitUserDoc = {
    falaisePacks: 2,
    unlockedMountains: [{ mountainId: vesuve.id }],
    fragments: 19,
  };
  let capturedFilter: Record<string, unknown> | null = null;
  let capturedUpdate: Record<string, unknown> | null = null;
  const now = new Date('2026-12-18T12:00:00Z');

  const result = await commitPackOpeningWith(
    {
      async findUser() {
        return structuredClone(doc);
      },
      async updateUser(filter, update) {
        capturedFilter = filter;
        capturedUpdate = update;
        return true;
      },
    },
    {
      userId: 'alice',
      tier: 'falaise',
      rolled: [
        { mountain: vesuve, rarity: 'common' },
        { mountain: everest, rarity: 'legendary' },
        { mountain: everest, rarity: 'legendary' },
      ],
      idempotency: { openingId: 'open-1', requestId: 'req-1' },
      now: () => now,
      rollTier: () => 'sommet',
    },
  );

  assert.equal(result.ok, true);
  if (!result.ok || result.alreadyCommitted) return;

  assert.equal(result.cards.length, 3);
  assert.equal(result.cards.at(-1)!.rarity, 'legendary');
  assert.equal(result.receipt?.openingId, 'open-1');
  assert.equal(result.receipt?.requestId, 'req-1');
  assert.deepEqual(result.receipt?.openedAt, now);

  const inc = (capturedUpdate as { $inc: Record<string, number> }).$inc;
  assert.equal(inc.falaisePacks, -1);
  assert.equal(inc.sommetTickets, 2);

  const set = (capturedUpdate as { $set: Record<string, number> }).$set;
  assert.equal(set.fragments, 0);

  const push = (capturedUpdate as { $push: { unlockedMountains: { $each: { mountainId: string }[] }; packOpenings: { $each: unknown[]; $slice: number } } }).$push;
  assert.deepEqual(
    push.unlockedMountains.$each.map(m => m.mountainId),
    [everest.id],
    'un sommet tiré deux fois dans le même pack n’est débloqué qu’une seule fois',
  );
  assert.equal(push.packOpenings.$slice, -MAX_PACK_OPENING_RECEIPTS);

  const and = (capturedFilter as { $and: Record<string, unknown>[] }).$and;
  assert.ok(and.some(c => JSON.stringify(c) === JSON.stringify({ 'unlockedMountains.mountainId': { $nin: [everest.id] } })));
  assert.ok(and.some(c => JSON.stringify(c) === JSON.stringify({ 'unlockedMountains.mountainId': { $all: [vesuve.id] } })));
  assert.ok(and.some(c => JSON.stringify(c) === JSON.stringify({ 'packOpenings.requestId': { $ne: 'req-1' } })));
});

test('document existant sans champs fragments/unlockedMountains/packOpenings : filtre compatible et commit réussi', () => {
  const legacy: PackCommitUserDoc = { sentierPacks: 1 };
  const plan = planPackCommit(legacy, [{ mountain: fuji, rarity: 'rare' }], new Date(1_000));
  const filter = buildPackCommitFilter('alice', 'sentier', legacy, plan, 'req-legacy');
  const update = buildPackCommitUpdate('sentier', plan, null);

  assert.deepEqual(filter.fragments, { $in: [0, null] });
  assert.ok(Array.isArray(filter.$and));
  assert.deepEqual((filter.$and as unknown[])[0], {
    $or: [{ unlockedMountains: { $size: 0 } }, { unlockedMountains: { $exists: false } }],
  });
  assert.equal((update.$inc as Record<string, number>).sentierPacks, -1);
});

test('conflit concurrent : réessaie sur le document frais sans double débit', async () => {
  let reads = 0;
  let writes = 0;

  const result = await commitPackOpeningWith(
    {
      async findUser() {
        reads++;
        return reads === 1
          ? { sentierPacks: 1, unlockedMountains: [], fragments: 0 }
          : { sentierPacks: 1, unlockedMountains: [{ mountainId: fuji.id }], fragments: 5 };
      },
      async updateUser() {
        writes++;
        return writes === 2;
      },
    },
    {
      userId: 'alice',
      tier: 'sentier',
      rolled: [{ mountain: fuji, rarity: 'rare' }],
      idempotency: { openingId: 'open-2', requestId: 'req-2' },
    },
  );

  assert.equal(reads, 2);
  assert.equal(writes, 2);
  assert.equal(result.ok, true);
  if (!result.ok || result.alreadyCommitted) return;
  assert.equal(result.cards[0].isDuplicate, true);
  assert.equal(result.cards[0].fragmentsGained, 3);
});

test('reçu déjà présent pour la même clé requestId : renvoyé tel quel sans second débit ni écriture', async () => {
  let writes = 0;
  const openedAt = new Date('2026-12-18T12:05:00Z');

  const result = await commitPackOpeningWith(
    {
      async findUser() {
        return {
          sentierPacks: 0,
          packOpenings: [
            {
              openingId: 'open-3',
              requestId: 'req-3',
              tier: 'sentier',
              cards: [{ mountainId: everest.id, rarity: 'legendary', isDuplicate: false, fragmentsGained: 0, expeditionsAwarded: 0 }],
              openedAt,
            },
          ],
        };
      },
      async updateUser() {
        writes++;
        return true;
      },
    },
    {
      userId: 'alice',
      tier: 'sentier',
      rolled: [{ mountain: fuji, rarity: 'rare' }],
      idempotency: { openingId: 'open-3', requestId: 'req-3' },
    },
  );

  assert.equal(writes, 0);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.alreadyCommitted, true);
  if (!result.alreadyCommitted) return;
  assert.equal(result.receipt.cards[0].mountainId, everest.id);
});

test('stock vide : refus no-pack sans aucune écriture', async () => {
  let writes = 0;
  const result = await commitPackOpeningWith(
    {
      async findUser() {
        return { sentierPacks: 0 };
      },
      async updateUser() {
        writes++;
        return true;
      },
    },
    {
      userId: 'alice',
      tier: 'sentier',
      rolled: [{ mountain: fuji, rarity: 'rare' }],
      idempotency: null,
    },
  );

  assert.deepEqual(result, { ok: false, reason: 'no-pack' });
  assert.equal(writes, 0);
});
