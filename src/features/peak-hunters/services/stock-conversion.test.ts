import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convertStocksOnceWith, STOCK_FIELDS, type StockConversion, type StoredStocks } from './stock-conversion';

const NOW = new Date('2026-12-21T12:00:00Z');

function store(initial: StoredStocks) {
  const doc: StoredStocks = structuredClone(initial);
  let concurrentOpening = false;
  return {
    doc,
    openPackDuringNextRead: () => (concurrentOpening = true),
    deps: {
      find: async () => {
        const read = structuredClone(doc);
        if (concurrentOpening) {
          concurrentOpening = false;
          doc.sentierPacks = (doc.sentierPacks ?? 0) - 1;
        }
        return read;
      },
      compareAndDrain: async (_userId: string, stored: Record<string, number | null>, conversion: StockConversion) => {
        if (doc.stockConversions?.some(c => c.receipt === conversion.receipt)) return false;
        if (STOCK_FIELDS.some(field => (doc[field] ?? null) !== stored[field])) return false;
        for (const field of STOCK_FIELDS) doc[field] = 0;
        doc.stockConversions = [...(doc.stockConversions ?? []), conversion];
        return true;
      },
    },
  };
}

test('fige les stocks, les remet à zéro et garde les montagnes ; un rejeu rend la même conversion', async () => {
  const s = store({ sentierPacks: 2, sommetTickets: 1, fragments: 7, unlockedMountains: [{}, {}] });
  const first = await convertStocksOnceWith(s.deps, 'alice', 'r', NOW);
  assert.equal(first?.sentierPacks, 2);
  assert.equal(first?.sommetTickets, 1);
  assert.equal(first?.falaisePacks, 0);
  assert.equal(first?.mountains, 2);
  assert.equal(s.doc.sentierPacks, 0);
  assert.equal(s.doc.unlockedMountains?.length, 2);

  s.doc.sentierPacks = 5;
  const replay = await convertStocksOnceWith(s.deps, 'alice', 'r', NOW);
  assert.deepEqual(replay, first);
  assert.equal(s.doc.sentierPacks, 5);
});

test('un pack ouvert pendant la conversion fait relire les stocks au lieu de convertir une valeur périmée', async () => {
  const s = store({ sentierPacks: 3 });
  s.openPackDuringNextRead();
  const conversion = await convertStocksOnceWith(s.deps, 'alice', 'r', NOW);
  assert.equal(conversion?.sentierPacks, 2);
  assert.equal(s.doc.sentierPacks, 0);
});
