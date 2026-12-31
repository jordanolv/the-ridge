import {
  PACK_WEEKLY_BUDGET,
  clampQuantity,
  findVariant,
  packTierOf,
  permanentId,
  quantityLabel,
  type ShopItem,
  type ShopVariant,
  type ShopWallet,
} from '../catalog';
import type { ShopPurchaseRecord, ShopPurchaseStore } from '../repositories/shop-purchase.repository';

const WAIT_STEP_MS = 100;
const WAIT_MAX_MS = 5_000;
const COMPLETE_ATTEMPTS = 3;
const COMPLETE_RETRY_MS = 100;

export type ShopPurchaseFailure = 'closed' | 'soon' | 'item' | 'variant' | 'limit' | 'funds' | 'grant' | 'busy' | 'owned';

export type ShopPurchaseResult =
  | {
      ok: true;
      replayed: boolean;
      item: ShopItem;
      variant?: ShopVariant;
      quantity: number;
      total: number;
      expiresAt?: Date;
      wallet: ShopWallet;
    }
  | { ok: false; reason: ShopPurchaseFailure };

export interface CommittedShopPurchaseProof {
  expiresAt: Date | null;
}

export interface ShopPurchaseDeps {
  isOpen(): Promise<boolean>;
  store: ShopPurchaseStore;
  reservePackBudget(userId: string, weekKey: string, amount: number, cap: number): Promise<boolean>;
  releasePackBudget(userId: string, weekKey: string, amount: number): Promise<void>;
  tryDebit(userId: string, amount: number): Promise<boolean>;
  /**
   * Débit et droit à vie dans une seule écriture, refusée si le droit existe déjà : deux achats simultanés
   * ne débitent qu'une fois. `receipt` est écrit avec eux et prouve l'achat au rejeu.
   */
  buyCardThemeForever?(userId: string, themeId: string, amount: number, receipt: string): Promise<'bought' | 'owned' | 'funds'>;
  buyAscensionSkinForever?: ShopPurchaseDeps['buyCardThemeForever'];
  refund(userId: string, amount: number): Promise<void>;
  canGrant?(userId: string, item: ShopItem, variant: ShopVariant | undefined): Promise<boolean>;
  grant(userId: string, item: ShopItem, variant: ShopVariant | undefined, qty: number): Promise<void>;
  extendRental(userId: string, itemId: string, variantId: string | undefined, days: number): Promise<Date>;
  /** Avec `requestId`, rejouable : une seule entrée par achat, et lève si elle n'a pas pu être écrite. */
  logBurn(userId: string, amount: number, reason: string, requestId?: string): Promise<void>;
  findCommitted?(userId: string, requestId: string, item: ShopItem): Promise<CommittedShopPurchaseProof | null>;
  getWallet(userId: string): Promise<ShopWallet>;
  weekKey(now: Date): string;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
}

export interface ShopPurchaseInput {
  userId: string;
  item: ShopItem;
  variantId?: string;
  quantity?: number;
  requestId?: string;
}

const defaultSleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

const isFailureReason = (value: string | null): value is ShopPurchaseFailure =>
  value === 'closed' ||
  value === 'soon' ||
  value === 'item' ||
  value === 'variant' ||
  value === 'limit' ||
  value === 'funds' ||
  value === 'grant' ||
  value === 'busy' ||
  value === 'owned';

async function retryStoreWrite(
  action: () => Promise<void>,
  errorMessage: string,
  sleep: (ms: number) => Promise<void>,
): Promise<boolean> {
  for (let attempt = 0; attempt < COMPLETE_ATTEMPTS; attempt++) {
    try {
      await action();
      return true;
    } catch (err) {
      if (attempt + 1 >= COMPLETE_ATTEMPTS) {
        console.error(errorMessage, err);
        return false;
      }
      await sleep(COMPLETE_RETRY_MS * (attempt + 1));
    }
  }
  return false;
}

async function completeWithRetries(
  store: ShopPurchaseStore,
  userId: string,
  requestId: string,
  expiresAt: Date | null,
  sleep: (ms: number) => Promise<void>,
): Promise<boolean> {
  return retryStoreWrite(
    () => store.complete(userId, requestId, expiresAt),
    `[Shop] Reçu d'achat non enregistré pour ${requestId}:`,
    sleep,
  );
}

async function failWithRetries(
  store: ShopPurchaseStore,
  userId: string,
  requestId: string,
  reason: ShopPurchaseFailure,
  sleep: (ms: number) => Promise<void>,
): Promise<boolean> {
  return retryStoreWrite(
    () => store.fail(userId, requestId, reason),
    `[Shop] Échec d'achat non enregistré pour ${requestId}:`,
    sleep,
  );
}

async function tryReconcilePending(
  deps: ShopPurchaseDeps,
  record: ShopPurchaseRecord,
  item: ShopItem,
  variant: ShopVariant | undefined,
  sleep: (ms: number) => Promise<void>,
): Promise<CommittedShopPurchaseProof | null> {
  if (!deps.findCommitted) return null;
  let committed: CommittedShopPurchaseProof | null = null;
  try {
    committed = await deps.findCommitted(record.userId, record.requestId, item);
  } catch (err) {
    console.error(`[Shop] Vérification de réconciliation impossible pour ${record.requestId}:`, err);
    return null;
  }
  if (!committed) return null;
  if (permanentId(item)) {
    try {
      await deps.logBurn(record.userId, -record.total, burnReason(item, variant, record.quantity), record.requestId);
    } catch (err) {
      console.error(`[Shop] Burn de l'achat à vie ${record.requestId} non journalisé à la reprise:`, err);
      return null;
    }
  }
  await completeWithRetries(deps.store, record.userId, record.requestId, committed.expiresAt, sleep);
  return committed;
}

async function replayExisting(
  deps: ShopPurchaseDeps,
  existing: ShopPurchaseRecord,
  item: ShopItem,
  variant: ShopVariant | undefined,
  qty: number,
  now: () => Date,
  sleep: (ms: number) => Promise<void>,
): Promise<ShopPurchaseResult> {
  if (
    existing.itemId !== item.id ||
    (existing.variantId ?? null) !== (variant?.id ?? null) ||
    existing.quantity !== qty
  ) {
    return { ok: false, reason: 'busy' };
  }

  let current = existing;
  const deadline = now().getTime() + WAIT_MAX_MS;
  const maxAttempts = Math.ceil(WAIT_MAX_MS / WAIT_STEP_MS);
  for (let attempt = 0; current.state === 'pending'; attempt++) {
    const reconciled = await tryReconcilePending(deps, current, item, variant, sleep);
    if (reconciled) {
      return {
        ok: true,
        replayed: true,
        item,
        variant,
        quantity: current.quantity,
        total: current.total,
        expiresAt: reconciled.expiresAt ?? undefined,
        wallet: await deps.getWallet(existing.userId),
      };
    }

    if (attempt >= maxAttempts || now().getTime() >= deadline) return { ok: false, reason: 'busy' };
    await sleep(WAIT_STEP_MS);
    current = (await deps.store.find(existing.userId, existing.requestId)) ?? current;
  }

  if (current.state === 'completed') {
    return {
      ok: true,
      replayed: true,
      item,
      variant,
      quantity: current.quantity,
      total: current.total,
      expiresAt: current.expiresAt ?? undefined,
      wallet: await deps.getWallet(existing.userId),
    };
  }

  return { ok: false, reason: isFailureReason(current.failureReason) ? current.failureReason : 'grant' };
}

export async function executeShopPurchase(
  deps: ShopPurchaseDeps,
  input: ShopPurchaseInput,
): Promise<ShopPurchaseResult> {
  const { userId, item, variantId, requestId } = input;
  const now = deps.now ?? (() => new Date());
  const sleep = deps.sleep ?? defaultSleep;

  if (!(await deps.isOpen())) return { ok: false, reason: 'closed' };
  if (item.soon) return { ok: false, reason: 'soon' };

  const variant = variantId ? findVariant(item, variantId) : undefined;
  if ((item.variants || item.colorPicker) && !variant) return { ok: false, reason: 'variant' };

  const entitlement = permanentId(item);
  const qty = entitlement ? 1 : clampQuantity(input.quantity ?? 1);
  const total = Math.round(item.price * qty);
  const currentNow = now();

  if (requestId) {
    const existing = await deps.store.reserve({
      userId,
      requestId,
      itemId: item.id,
      variantId: variant?.id ?? null,
      quantity: qty,
      total,
      createdAt: currentNow,
    });
    if (existing) {
      return replayExisting(deps, existing, item, variant, qty, now, sleep);
    }
  }

  const settleFail = async (reason: ShopPurchaseFailure): Promise<ShopPurchaseResult> => {
    if (requestId) {
      await failWithRetries(deps.store, userId, requestId, reason, sleep);
    }
    return { ok: false, reason };
  };

  if (deps.canGrant) {
    let allowed: boolean;
    try {
      allowed = await deps.canGrant(userId, item, variant);
    } catch (err) {
      console.error(`[Shop] Vérification canGrant échouée pour ${item.id}:`, err);
      return settleFail('grant');
    }
    if (!allowed) return settleFail('grant');
  }

  if (entitlement) {
    const buy = item.ascensionSkin ? deps.buyAscensionSkinForever : deps.buyCardThemeForever;
    if (!buy) return settleFail('grant');
    let outcome: 'bought' | 'owned' | 'funds';
    try {
      outcome = await buy(userId, entitlement, total, shopReceipt(requestId ?? `${userId}:${currentNow.getTime()}`));
    } catch (err) {
      console.error(`[Shop] Achat à vie échoué pour ${item.id}:`, err);
      return settleFail('grant');
    }
    if (outcome !== 'bought') return settleFail(outcome);
    return settleSuccess(deps, { userId, item, variant, qty, total, requestId, expiresAt: undefined, sleep });
  }

  const weekKey = deps.weekKey(currentNow);
  const isPack = packTierOf(item) !== undefined;
  const releaseBudget = async () => {
    if (!isPack) return;
    try {
      await deps.releasePackBudget(userId, weekKey, total);
    } catch (err) {
      console.error(`[Shop] Libération du budget packs échouée pour ${item.id}:`, err);
    }
  };

  if (isPack) {
    let reserved: boolean;
    try {
      reserved = await deps.reservePackBudget(userId, weekKey, total, PACK_WEEKLY_BUDGET);
    } catch (err) {
      console.error(`[Shop] Réservation du budget packs échouée pour ${item.id}:`, err);
      return settleFail('grant');
    }
    if (!reserved) return settleFail('limit');
  }

  let debited: boolean;
  try {
    debited = await deps.tryDebit(userId, total);
  } catch (err) {
    await releaseBudget();
    console.error(`[Shop] Débit échoué pour ${item.id}:`, err);
    return settleFail('grant');
  }
  if (!debited) {
    await releaseBudget();
    return settleFail('funds');
  }

  let expiresAt: Date | undefined;
  try {
    await deps.grant(userId, item, variant, qty);
    if (item.durationDays) {
      expiresAt = await deps.extendRental(userId, item.id, variant?.id, item.durationDays * qty);
    }
  } catch (err) {
    try {
      await deps.refund(userId, total);
    } catch (refundErr) {
      console.error(`[Shop] Remboursement échoué après erreur de livraison pour ${item.id}:`, refundErr);
    }
    await releaseBudget();
    console.error(`[Shop] Livraison échouée pour ${item.id}, achat remboursé:`, err);
    return settleFail('grant');
  }

  return settleSuccess(deps, { userId, item, variant, qty, total, requestId, expiresAt, sleep });
}

export const shopReceipt = (requestId: string) => `shop:${requestId}`;

function burnReason(item: ShopItem, variant: ShopVariant | undefined, qty: number): string {
  const label = variant ? `${item.label} — ${variant.label}` : item.label;
  const suffix = qty > 1 ? ` (${quantityLabel(item, qty)})` : '';
  return `Boutique — ${label}${suffix}`;
}

async function settleSuccess(
  deps: ShopPurchaseDeps,
  purchase: {
    userId: string;
    item: ShopItem;
    variant: ShopVariant | undefined;
    qty: number;
    total: number;
    requestId?: string;
    expiresAt: Date | undefined;
    sleep: (ms: number) => Promise<void>;
  },
): Promise<ShopPurchaseResult> {
  const { userId, item, variant, qty, total, requestId, expiresAt, sleep } = purchase;
  const burned = await deps.logBurn(userId, -total, burnReason(item, variant, qty), requestId).then(
    () => true,
    err => {
      console.error(`[Shop] Journalisation burn échouée pour ${item.id}:`, err);
      return false;
    },
  );

  if (requestId && (burned || !permanentId(item))) {
    await completeWithRetries(deps.store, userId, requestId, expiresAt ?? null, sleep);
  }

  return {
    ok: true,
    replayed: false,
    item,
    variant,
    quantity: qty,
    total,
    expiresAt,
    wallet: await deps.getWallet(userId),
  };
}
