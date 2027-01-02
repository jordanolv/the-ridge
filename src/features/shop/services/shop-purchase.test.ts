import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PACK_WEEKLY_BUDGET, findItem, permanentThemeItemId } from '../catalog';
import { executeShopPurchase, shopReceipt, type ShopPurchaseDeps } from './shop-purchase';
import type { NewShopPurchase, ShopPurchaseRecord, ShopPurchaseStore } from '../repositories/shop-purchase.repository';

function harness(options: {
  open?: boolean;
  balance?: number;
  packSpent?: number;
  grantDelayMs?: number;
  failGrant?: boolean;
  canGrant?: boolean;
  failCompleteCount?: number;
  throwReserveBudget?: boolean;
  throwTryDebit?: boolean;
  throwCanGrant?: boolean;
  failBurnCount?: number;
} = {}) {
  let remainingBurnFailures = options.failBurnCount ?? 0;
  let balance = options.balance ?? 200;
  let packSpent = options.packSpent ?? 0;
  let remainingCompleteFailures = options.failCompleteCount ?? 0;
  const records = new Map<string, ShopPurchaseRecord>();
  const grants: { userId: string; itemId: string; variantId?: string; qty: number }[] = [];
  const burns: { userId: string; amount: number; reason: string; requestId?: string }[] = [];
  const rentals = new Map<string, { variantId?: string; expiresAt: Date }>();
  const ownedForever = new Set<string>();
  const debitReceipts = new Set<string>();
  const now = new Date('2026-12-18T12:00:00Z');

  const key = (userId: string, requestId: string) => `${userId}:${requestId}`;

  const store: ShopPurchaseStore = {
    async reserve(entry: NewShopPurchase) {
      const k = key(entry.userId, entry.requestId);
      const existing = records.get(k);
      if (existing) return structuredClone(existing);
      records.set(k, {
        ...entry,
        state: 'pending',
        failureReason: null,
        expiresAt: null,
      });
      return null;
    },
    async find(userId, requestId) {
      const rec = records.get(key(userId, requestId));
      return rec ? structuredClone(rec) : null;
    },
    async complete(userId, requestId, expiresAt) {
      if (remainingCompleteFailures > 0) {
        remainingCompleteFailures--;
        throw new Error('échec transitoire complete');
      }
      const rec = records.get(key(userId, requestId));
      if (rec && rec.state === 'pending') {
        rec.state = 'completed';
        rec.expiresAt = expiresAt;
      }
    },
    async fail(userId, requestId, reason) {
      const rec = records.get(key(userId, requestId));
      if (rec && rec.state === 'pending') {
        rec.state = 'failed';
        rec.failureReason = reason;
      }
    },
  };

  const deps: ShopPurchaseDeps = {
    isOpen: async () => options.open ?? true,
    store,
    async reservePackBudget(_userId, _weekKey, amount, cap) {
      if (options.throwReserveBudget) throw new Error('erreur transitoire budget');
      if (packSpent + amount > cap) return false;
      packSpent += amount;
      return true;
    },
    async releasePackBudget(_userId, _weekKey, amount) {
      packSpent = Math.max(0, packSpent - amount);
    },
    async tryDebit(_userId, amount) {
      if (options.throwTryDebit) throw new Error('erreur transitoire débit');
      if (balance < amount) return false;
      balance -= amount;
      return true;
    },
    async refund(_userId, amount) {
      balance += amount;
    },
    async buyCardThemeForever(userId, themeId, amount, receipt) {
      await new Promise(resolve => setTimeout(resolve, 1));
      if (ownedForever.has(`${userId}:${themeId}`)) return 'owned';
      if (balance < amount) return 'funds';
      balance -= amount;
      ownedForever.add(`${userId}:${themeId}`);
      debitReceipts.add(`${userId}:${receipt}`);
      return 'bought';
    },
    canGrant:
      options.canGrant === undefined && !options.throwCanGrant
        ? undefined
        : async () => {
            if (options.throwCanGrant) throw new Error('erreur transitoire canGrant');
            return options.canGrant!;
          },
    async grant(userId, item, variant, qty) {
      if (options.grantDelayMs) {
        await new Promise(resolve => setTimeout(resolve, options.grantDelayMs));
      }
      if (options.failGrant) throw new Error('livraison cassée');
      grants.push({ userId, itemId: item.id, variantId: variant?.id, qty });
    },
    async extendRental(userId, itemId, variantId, days) {
      const expiresAt = new Date(now.getTime() + days * 86_400_000);
      rentals.set(`${userId}:${itemId}`, { variantId, expiresAt });
      return expiresAt;
    },
    async logBurn(userId, amount, reason, requestId) {
      await new Promise(resolve => setTimeout(resolve, 1));
      if (remainingBurnFailures > 0) {
        remainingBurnFailures--;
        throw new Error('journal économie indisponible');
      }
      if (requestId && burns.some(burn => burn.userId === userId && burn.requestId === requestId)) return;
      burns.push({ userId, amount, reason, requestId });
    },
    async findCommitted(userId, requestId, item) {
      if (item.cardTheme || item.ascensionSkin) return debitReceipts.has(`${userId}:${shopReceipt(requestId)}`) ? { expiresAt: null } : null;
      const burned = burns.some(b => b.userId === userId && b.requestId === requestId);
      if (!burned) return null;
      if (!item.durationDays) return { expiresAt: null };
      const rental = rentals.get(`${userId}:${item.id}`);
      return { expiresAt: rental?.expiresAt ?? null };
    },
    async getWallet() {
      return { balance, packBudgetLeft: Math.max(0, PACK_WEEKLY_BUDGET - packSpent) };
    },
    weekKey: () => '2026-W51',
    now: () => now,
    sleep: ms => new Promise(resolve => setTimeout(resolve, Math.min(ms, 10))),
  };

  return {
    deps,
    store,
    debitReceipts,
    records,
    grants,
    burns,
    rentals,
    ownedForever,
    balance: () => balance,
    packSpent: () => packSpent,
  };
}

test('achat de pack réussi : débit exact, pack livré, budget mis à jour et burn journalisé après livraison', async () => {
  const h = harness({ balance: 100, packSpent: 30 });
  const item = findItem('pack-falaise')!;

  const result = await executeShopPurchase(h.deps, {
    userId: 'alice',
    item,
    quantity: 2,
    requestId: 'buy-pack-1',
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.replayed, false);
  assert.equal(result.total, 50);
  assert.equal(h.balance(), 50);
  assert.equal(h.packSpent(), 80);
  assert.equal(result.wallet.balance, 50);
  assert.equal(result.wallet.packBudgetLeft, 120);
  assert.deepEqual(h.grants, [{ userId: 'alice', itemId: 'pack-falaise', variantId: undefined, qty: 2 }]);
  assert.equal(h.burns.length, 1);
  assert.equal(h.burns[0].amount, -50);
});

test('double-clic simultané avec la même clé d’idempotence : un seul débit, une seule livraison, un seul burn', async () => {
  const h = harness({ balance: 100, packSpent: 0, grantDelayMs: 25 });
  const item = findItem('pack-sommet')!;

  const [first, second] = await Promise.all([
    executeShopPurchase(h.deps, { userId: 'alice', item, quantity: 1, requestId: 'idem-click-01' }),
    executeShopPurchase(h.deps, { userId: 'alice', item, quantity: 1, requestId: 'idem-click-01' }),
  ]);

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(h.balance(), 55);
  assert.equal(h.packSpent(), 45);
  assert.equal(h.grants.length, 1);
  assert.equal(h.burns.length, 1);
  assert.equal([first, second].filter(r => r.ok && r.replayed).length, 1);
});

test('concurrence sans même clé avec solde juste : un seul achat passe, le solde ne passe jamais en négatif', async () => {
  const h = harness({ balance: 40 });
  const item = findItem('role-color')!;

  const [a, b] = await Promise.all([
    executeShopPurchase(h.deps, { userId: 'alice', item, variantId: 'e74c3c', quantity: 1, requestId: 'role-req-a' }),
    executeShopPurchase(h.deps, { userId: 'alice', item, variantId: '3498db', quantity: 1, requestId: 'role-req-b' }),
  ]);

  const ok = [a, b].filter(r => r.ok);
  const failed = [a, b].filter(r => !r.ok);
  assert.equal(ok.length, 1);
  assert.equal(failed.length, 1);
  assert.deepEqual(failed[0], { ok: false, reason: 'funds' });
  assert.equal(h.balance(), 0);
  assert.equal(h.grants.length, 1);
  assert.equal(h.burns.length, 1);
});

test('concurrence au plafond hebdomadaire de 200 RC : un seul pack passe, quota respecté et solde intact pour le refusé', async () => {
  const h = harness({ balance: 500, packSpent: 155 });
  const item = findItem('pack-sommet')!;

  const [a, b] = await Promise.all([
    executeShopPurchase(h.deps, { userId: 'alice', item, quantity: 1, requestId: 'quota-req-a' }),
    executeShopPurchase(h.deps, { userId: 'alice', item, quantity: 1, requestId: 'quota-req-b' }),
  ]);

  const ok = [a, b].filter(r => r.ok);
  const failed = [a, b].filter(r => !r.ok);
  assert.equal(ok.length, 1);
  assert.equal(failed.length, 1);
  assert.deepEqual(failed[0], { ok: false, reason: 'limit' });
  assert.equal(h.packSpent(), PACK_WEEKLY_BUDGET);
  assert.equal(h.balance(), 455);
});

test('livraison échouée : remboursement intégral, budget libéré et aucun log burn', async () => {
  const h = harness({ balance: 100, packSpent: 50, failGrant: true });
  const item = findItem('pack-sentier')!;

  const result = await executeShopPurchase(h.deps, {
    userId: 'alice',
    item,
    quantity: 2,
    requestId: 'fail-grant-01',
  });

  assert.deepEqual(result, { ok: false, reason: 'grant' });
  assert.equal(h.balance(), 100);
  assert.equal(h.packSpent(), 50);
  assert.equal(h.burns.length, 0);
});

test('pré-vérification canGrant refusée (ex. membre introuvable pour rôle coloré) : aucun débit ni burn', async () => {
  const h = harness({ balance: 100, canGrant: false });
  const item = findItem('role-color')!;

  const result = await executeShopPurchase(h.deps, {
    userId: 'alice',
    item,
    variantId: 'ff8800',
    quantity: 1,
    requestId: 'no-member-01',
  });

  assert.deepEqual(result, { ok: false, reason: 'grant' });
  assert.equal(h.balance(), 100);
  assert.equal(h.burns.length, 0);
});

test('boutique fermée ou variante manquante : refus propre sans toucher au portefeuille', async () => {
  const closed = harness({ open: false, balance: 100 });
  assert.deepEqual(
    await executeShopPurchase(closed.deps, { userId: 'alice', item: findItem('pack-sentier')!, requestId: 'closed-01' }),
    { ok: false, reason: 'closed' },
  );
  assert.equal(closed.balance(), 100);

  const missingVariant = harness({ balance: 100 });
  assert.deepEqual(
    await executeShopPurchase(missingVariant.deps, { userId: 'alice', item: findItem('role-color')!, requestId: 'var-01' }),
    { ok: false, reason: 'variant' },
  );
  assert.equal(missingVariant.balance(), 100);
});

test('clé d’idempotence réutilisée avec un autre article : refus busy sans double achat', async () => {
  const h = harness({ balance: 200 });
  const sentier = findItem('pack-sentier')!;
  const falaise = findItem('pack-falaise')!;

  const first = await executeShopPurchase(h.deps, { userId: 'alice', item: sentier, quantity: 1, requestId: 'reused-key-1' });
  const second = await executeShopPurchase(h.deps, { userId: 'alice', item: falaise, quantity: 1, requestId: 'reused-key-1' });

  assert.equal(first.ok, true);
  assert.deepEqual(second, { ok: false, reason: 'busy' });
  assert.equal(h.balance(), 185);
  assert.equal(h.grants.length, 1);
});

test('échec de finalisation du reçu après livraison : le renvoi réconcilie le reçu sans double débit ni double livraison', async () => {
  const h = harness({ balance: 150, failCompleteCount: 3 });
  const item = findItem('role-color')!;

  const first = await executeShopPurchase(h.deps, {
    userId: 'alice',
    item,
    variantId: 'e74c3c',
    quantity: 1,
    requestId: 'reconcile-01',
  });
  assert.equal(first.ok, true);
  assert.equal(h.records.get('alice:reconcile-01')?.state, 'pending');

  const retry = await executeShopPurchase(h.deps, {
    userId: 'alice',
    item,
    variantId: 'e74c3c',
    quantity: 1,
    requestId: 'reconcile-01',
  });
  assert.equal(retry.ok, true);
  if (!retry.ok) return;
  assert.equal(retry.replayed, true);
  assert.ok(retry.expiresAt instanceof Date);
  assert.equal(h.records.get('alice:reconcile-01')?.state, 'completed');
  assert.equal(h.balance(), 110);
  assert.equal(h.grants.length, 1);
  assert.equal(h.burns.length, 1);
});

test('erreur transitoire avant livraison (reservePackBudget / tryDebit / canGrant) : le reçu passe en failed et ne reste jamais bloqué en busy', async () => {
  const pack = findItem('pack-sentier')!;

  const budgetFail = harness({ balance: 100, packSpent: 10, throwReserveBudget: true });
  const firstBudget = await executeShopPurchase(budgetFail.deps, {
    userId: 'alice',
    item: pack,
    quantity: 1,
    requestId: 'pre-delivery-budget-01',
  });
  assert.deepEqual(firstBudget, { ok: false, reason: 'grant' });
  assert.equal(budgetFail.records.get('alice:pre-delivery-budget-01')?.state, 'failed');
  assert.equal(budgetFail.balance(), 100);
  assert.equal(budgetFail.packSpent(), 10);
  assert.equal(budgetFail.burns.length, 0);

  const replayBudget = await executeShopPurchase(budgetFail.deps, {
    userId: 'alice',
    item: pack,
    quantity: 1,
    requestId: 'pre-delivery-budget-01',
  });
  assert.deepEqual(replayBudget, { ok: false, reason: 'grant' });

  const debitFail = harness({ balance: 100, packSpent: 10, throwTryDebit: true });
  const firstDebit = await executeShopPurchase(debitFail.deps, {
    userId: 'alice',
    item: pack,
    quantity: 1,
    requestId: 'pre-delivery-debit-01',
  });
  assert.deepEqual(firstDebit, { ok: false, reason: 'grant' });
  assert.equal(debitFail.records.get('alice:pre-delivery-debit-01')?.state, 'failed');
  assert.equal(debitFail.packSpent(), 10);
  assert.equal(debitFail.grants.length, 0);
  assert.equal(debitFail.burns.length, 0);

  const role = findItem('role-color')!;
  const canGrantFail = harness({ balance: 100, throwCanGrant: true });
  const firstCanGrant = await executeShopPurchase(canGrantFail.deps, {
    userId: 'alice',
    item: role,
    variantId: 'e74c3c',
    quantity: 1,
    requestId: 'pre-delivery-cangrant-01',
  });
  assert.deepEqual(firstCanGrant, { ok: false, reason: 'grant' });
  assert.equal(canGrantFail.records.get('alice:pre-delivery-cangrant-01')?.state, 'failed');
  assert.equal(canGrantFail.balance(), 100);
});

const DESIGN_2026 = findItem(permanentThemeItemId('2026'))!;

test('design 2026 à vie : 749 RC ne suffisent pas, rien n’est débité ni acquis', async () => {
  const h = harness({ balance: 749 });
  const result = await executeShopPurchase(h.deps, { userId: 'alice', item: DESIGN_2026, requestId: 'design-749' });

  assert.deepEqual(result.ok ? null : result.reason, 'funds');
  assert.equal(h.balance(), 749);
  assert.equal(h.ownedForever.size, 0);
  assert.deepEqual(h.burns, []);
});

test('design 2026 à vie : 750 RC débités et brûlés une fois, sans location ni expiration, rejeu sans second débit', async () => {
  const h = harness({ balance: 750 });
  const input = { userId: 'alice', item: DESIGN_2026, requestId: 'design-750' };

  const result = await executeShopPurchase(h.deps, input);
  const replay = await executeShopPurchase(h.deps, input);

  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.total, 750);
  assert.equal(result.expiresAt, undefined);
  assert.equal(replay.ok && replay.replayed, true);
  assert.equal(h.balance(), 0);
  assert.deepEqual([...h.ownedForever], ['alice:2026']);
  assert.equal(h.rentals.size, 0, 'aucune location créée');
  assert.deepEqual(h.grants, [], 'le droit est écrit avec le débit, pas par une livraison à part');
  assert.deepEqual(h.burns.map(burn => burn.amount), [-750]);
});

test('design 2026 à vie : deux achats simultanés avec des clés différentes ne débitent qu’une fois', async () => {
  const h = harness({ balance: 2000 });
  const [first, second] = await Promise.all([
    executeShopPurchase(h.deps, { userId: 'alice', item: DESIGN_2026, requestId: 'design-a' }),
    executeShopPurchase(h.deps, { userId: 'alice', item: DESIGN_2026, requestId: 'design-b' }),
  ]);

  assert.deepEqual([first.ok, second.ok].sort(), [false, true]);
  const refused = first.ok ? second : first;
  assert.deepEqual(refused.ok ? null : refused.reason, 'owned');
  assert.equal(h.balance(), 1250);
  assert.deepEqual(h.burns.map(burn => burn.amount), [-750]);
});

test('design 2026 à vie : déjà acquis, un nouvel achat est refusé sans débit et la quantité est ignorée', async () => {
  const h = harness({ balance: 3000 });
  const first = await executeShopPurchase(h.deps, { userId: 'alice', item: DESIGN_2026, quantity: 4, requestId: 'design-x4' });
  const again = await executeShopPurchase(h.deps, { userId: 'alice', item: DESIGN_2026, requestId: 'design-encore' });

  assert.equal(first.ok && first.total, 750);
  assert.deepEqual(again.ok ? null : again.reason, 'owned');
  assert.equal(again.ok ? null : h.records.get('alice:design-encore')?.failureReason, 'owned');
  assert.equal(h.balance(), 2250);
});

test('location de design : 50 RC pour 30 jours, inchangée par la vente à vie', async () => {
  const h = harness({ balance: 120 });
  const item = findItem('profile-theme')!;
  const rental = { ...item, soon: false, variants: [{ id: 'aurore', label: 'Aurore', color: 0x1abc9c, emoji: '🪪' }] };
  const result = await executeShopPurchase(h.deps, { userId: 'alice', item: rental, variantId: 'aurore', requestId: 'location-aurore' });

  assert.equal(result.ok && result.total, 50);
  assert.equal(result.ok && result.expiresAt?.toISOString(), '2027-01-17T12:00:00.000Z');
  assert.equal(h.ownedForever.size, 0);
});

async function crashAfterLifetimeDebit(h: ReturnType<typeof harness>, requestId: string) {
  await h.store.reserve({ userId: 'alice', requestId, itemId: DESIGN_2026.id, variantId: null, quantity: 1, total: 750, createdAt: new Date() });
  assert.equal(await h.deps.buyCardThemeForever!('alice', DESIGN_2026.cardTheme!, 750, shopReceipt(requestId)), 'bought');
}

test('design 2026 à vie : crash entre le débit et le journal, le renvoi écrit le burn une fois sans nouveau débit', async () => {
  const h = harness({ balance: 750 });
  await crashAfterLifetimeDebit(h, 'design-crash');

  const replay = await executeShopPurchase(h.deps, { userId: 'alice', item: DESIGN_2026, requestId: 'design-crash' });

  assert.equal(replay.ok && replay.replayed, true);
  assert.equal(h.records.get('alice:design-crash')?.state, 'completed');
  assert.equal(h.balance(), 0);
  assert.deepEqual([...h.ownedForever], ['alice:2026']);
  assert.deepEqual(h.grants, []);
  assert.deepEqual(h.burns, [{ userId: 'alice', amount: -750, reason: `Boutique — ${DESIGN_2026.label}`, requestId: 'design-crash' }]);
});

test('design 2026 à vie : renvois répétés, en série puis simultanés, après un crash : un seul burn', async () => {
  const h = harness({ balance: 900 });
  await crashAfterLifetimeDebit(h, 'design-replays');
  const input = { userId: 'alice', item: DESIGN_2026, requestId: 'design-replays' };

  for (let i = 0; i < 3; i++) assert.equal((await executeShopPurchase(h.deps, input)).ok, true);
  const concurrent = await Promise.all(Array.from({ length: 5 }, () => executeShopPurchase(h.deps, input)));

  assert.ok(concurrent.every(result => result.ok && result.replayed));
  assert.equal(h.balance(), 150);
  assert.deepEqual(h.burns.map(burn => burn.amount), [-750]);
});

test('design 2026 à vie : renvois simultanés pendant le crash, avant toute reprise : un seul burn', async () => {
  const h = harness({ balance: 750 });
  await crashAfterLifetimeDebit(h, 'design-race');
  const input = { userId: 'alice', item: DESIGN_2026, requestId: 'design-race' };

  const results = await Promise.all(Array.from({ length: 4 }, () => executeShopPurchase(h.deps, input)));

  assert.ok(results.every(result => result.ok));
  assert.deepEqual(h.burns.map(burn => burn.amount), [-750]);
  assert.equal(h.balance(), 0);
});

test('design 2026 à vie : journal indisponible au premier passage, l’achat reste à réconcilier et le renvoi écrit le burn', async () => {
  const h = harness({ balance: 750, failBurnCount: 1 });
  const input = { userId: 'alice', item: DESIGN_2026, requestId: 'design-burn-down' };

  const first = await executeShopPurchase(h.deps, input);
  assert.equal(first.ok && !first.replayed, true);
  assert.equal(h.records.get('alice:design-burn-down')?.state, 'pending', 'sans burn écrit, l’achat n’est pas clos');
  assert.deepEqual(h.burns, []);

  const replay = await executeShopPurchase(h.deps, input);
  assert.equal(replay.ok && replay.replayed, true);
  assert.equal(h.records.get('alice:design-burn-down')?.state, 'completed');
  assert.deepEqual(h.burns.map(burn => burn.amount), [-750]);
  assert.equal(h.balance(), 0);
});

test('design 2026 à vie : double clic avec la même clé pendant l’achat : un débit, un burn', async () => {
  const h = harness({ balance: 2000 });
  const input = { userId: 'alice', item: DESIGN_2026, requestId: 'design-double' };

  const results = await Promise.all([executeShopPurchase(h.deps, input), executeShopPurchase(h.deps, input)]);

  assert.ok(results.every(result => result.ok));
  assert.equal(h.balance(), 1250);
  assert.deepEqual(h.burns.map(burn => burn.amount), [-750]);
  assert.equal(h.records.get('alice:design-double')?.state, 'completed');
});

test('skin permanent : un débit, un burn, aucune location même en cas de double achat', async () => {
  const h = harness({ balance: 100 });
  h.deps.buyAscensionSkinForever = h.deps.buyCardThemeForever;
  const item = { ...findItem('ascension-skin')!, price: 7, soon: false };
  const buy = (requestId: string) => executeShopPurchase(h.deps, { userId: 'alice', item, quantity: 3, requestId });
  const results = await Promise.all([buy('skin-a'), buy('skin-b')]);
  assert.equal(results.filter(result => result.ok).length, 1);
  assert.ok(results.some(result => 'reason' in result && result.reason === 'owned'));
  await buy('skin-a');
  assert.equal(h.balance(), 93);
  assert.deepEqual(h.burns.map(burn => burn.amount), [-7]);
  assert.equal(h.rentals.size, 0);
});

test('skin Astronaute : 499 RC ne suffisent pas, 500 RC débités une fois pour le skin astronaute, sans location', async () => {
  const item = findItem('ascension-skin-astronaute')!;
  const setup = (balance: number) => {
    const h = harness({ balance });
    const bought: string[] = [];
    h.deps.buyAscensionSkinForever = (userId, skinId, amount, receipt) => {
      bought.push(`${skinId}:${amount}`);
      return h.deps.buyCardThemeForever!(userId, skinId, amount, receipt);
    };
    const buy = (requestId: string) => executeShopPurchase(h.deps, { userId: 'alice', item, quantity: 2, requestId });
    return { h, bought, buy };
  };
  const poor = setup(499);
  assert.deepEqual(await poor.buy('astro-poor'), { ok: false, reason: 'funds' });
  assert.equal(poor.h.balance(), 499);
  assert.equal(poor.h.burns.length, 0);

  const { h, bought, buy } = setup(1000);
  assert.equal((await buy('astro-a')).ok, true);
  assert.deepEqual(await buy('astro-b'), { ok: false, reason: 'owned' });
  assert.equal(h.balance(), 500);
  assert.deepEqual(h.burns.map(burn => burn.amount), [-500]);
  assert.equal(h.rentals.size, 0);
  assert.deepEqual(bought, ['astronaute:500', 'astronaute:500']);
});

test('skin annoncé bientôt : refus sans débit, réservation ou livraison', async () => {
  const h = harness();
  const item = { ...findItem('ascension-skin')!, soon: true };
  const result = await executeShopPurchase(h.deps, { userId: 'alice', item, requestId: 'skin-soon' });
  assert.deepEqual(result, { ok: false, reason: 'soon' });
  assert.equal(h.balance(), 200);
  assert.equal(h.records.size + h.burns.length + h.grants.length + h.rentals.size, 0);
});
