import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ContainerBuilder, MessageFlags, type MessageCreateOptions } from 'discord.js';
import { findItem, findVariant } from '../../../shared/shop';
import type { ActivityEchoTarget, EchoDelivery, EchoDestination, RefugeEchoPublisher } from '../../../shared/refuge/activity-echo';
import { ActivityShopService, type ActivityShopDeps } from './activity-shop.service';
import { ShopPublicationService } from './shop-publication.service';
import { SHOP_ECHO_ACCENT, type PublishedShopPurchase } from './shop-publication.view';
import { peakHuntersGateway } from '../../../shared/peak-hunters';
import { PACK_WEEKLY_BUDGET, shopGateway } from '../../../shared/shop';

const GUILD = '900000000000000001';
const ACTIVITY_CHANNEL = '900000000000000020';

type Json = { accent_color?: number; content?: string; custom_id?: string; components?: Json[] };

function cardDetails(message: MessageCreateOptions) {
  const [container] = (message.components ?? []) as ContainerBuilder[];
  const json = container.toJSON() as unknown as Json;
  const blocks = json.components ?? [];
  return {
    accentColor: json.accent_color,
    text: blocks.filter(block => block.content).map(block => block.content).join('\n'),
    buttons: blocks.flatMap(block => block.components ?? []).map(button => button.custom_id),
  };
}

function harness(targetOverrides: Partial<ActivityEchoTarget> = {}) {
  const sent: { channelId: string; message: MessageCreateOptions }[] = [];
  const refusals = new Map<string, EchoDelivery>();
  const threads = new Set<string>();
  const warnings: string[] = [];
  let failWith: Error | null = null;
  let now = Date.parse('2026-12-20T12:00:00Z');

  const target: ActivityEchoTarget = {
    guildId: GUILD,
    channelId: ACTIVITY_CHANNEL,
    contextualButtonsEnabled: true,
    activityButtons: { inventory: true, shop: true, cards: true, boosters: true, home: true, tcg: true, arena: true, ascension: true },
    ...targetOverrides,
  };

  const publisher: RefugeEchoPublisher = {
    async publish(channelId: string, build: (destination: EchoDestination) => MessageCreateOptions): Promise<EchoDelivery> {
      await new Promise(resolve => setImmediate(resolve));
      if (failWith) throw failWith;
      const refusal = refusals.get(channelId);
      if (refusal) return refusal;
      sent.push({ channelId, message: build({ inThread: threads.has(channelId) }) });
      return { ok: true };
    },
  };

  const service = new ShopPublicationService({
    target: async () => target,
    publisher,
    warn: async message => {
      warnings.push(message);
    },
    now: () => now,
  });

  return {
    service,
    sent,
    refusals,
    threads,
    warnings,
    target,
    setFail: (error: Error | null) => {
      failWith = error;
    },
    advance: (ms: number) => {
      now += ms;
    },
  };
}

function purchaseOf(
  itemId: string,
  overrides: Partial<PublishedShopPurchase> & { variantId?: string } = {},
): PublishedShopPurchase {
  const item = findItem(itemId)!;
  const variant = overrides.variantId ? findVariant(item, overrides.variantId) : undefined;
  const quantity = overrides.quantity ?? 1;
  return {
    userId: overrides.userId ?? 'u1',
    requestId: overrides.requestId ?? `req-${itemId}-1`,
    item,
    variant,
    quantity,
    total: overrides.total ?? item.price * quantity,
    expiresAt: overrides.expiresAt,
  };
}

test('écho boutique : rôle coloré (uni et dégradé), Design 2026 à vie et pack en Components V2 sans ping', async () => {
  const h = harness();
  const expiresAt = new Date('2027-01-20T12:00:00Z');

  const colorOutcome = await h.service.publish(
    purchaseOf('role-color', { variantId: 'f39c12', expiresAt, requestId: 'req-color-1' }),
  );
  assert.deepEqual(colorOutcome, { status: 'published', channelId: ACTIVITY_CHANNEL });
  const colorPost = h.sent[0].message;
  assert.equal(colorPost.flags, MessageFlags.IsComponentsV2);
  assert.deepEqual(colorPost.allowedMentions, { parse: [] });
  const colorCard = cardDetails(colorPost);
  assert.equal(colorCard.accentColor, 0xf39c12);
  assert.match(colorCard.text, /## 🛒 Achat en boutique/);
  assert.match(colorCard.text, /<@u1> vient d’acheter 🎨 \*\*Rôle coloré\*\* — \*\*Ambre\*\* \(`#F39C12`\)/);
  assert.match(colorCard.text, /\*\*40\*\* .*1 mois/);
  assert.deepEqual(colorCard.buttons, ['activity:open:shop', 'activity:open:home']);

  const foreverOutcome = await h.service.publish(
    purchaseOf('card-theme-2026', { requestId: 'req-2026-1' }),
  );
  assert.deepEqual(foreverOutcome, { status: 'published', channelId: ACTIVITY_CHANNEL });
  const foreverCard = cardDetails(h.sent[1].message);
  assert.equal(foreverCard.accentColor, SHOP_ECHO_ACCENT);
  assert.match(foreverCard.text, /Design 2026/);
  assert.match(foreverCard.text, /750/);
  assert.doesNotMatch(foreverCard.text, /à vie|permanent|toujours/i);

  const gradientOutcome = await h.service.publish(
    purchaseOf('role-color', { userId: 'u2', variantId: 'ff8800-3498db', quantity: 2, requestId: 'req-grad-1' }),
  );
  assert.deepEqual(gradientOutcome, { status: 'published', channelId: ACTIVITY_CHANNEL });
  const gradCard = cardDetails(h.sent[2].message);
  assert.equal(gradCard.accentColor, 0xff8800);
  assert.match(gradCard.text, /#FF8800 → #3498DB/);
  assert.match(gradCard.text, /2 mois/);
});

test('écho boutique : boutons contextuels selon la config et le type de salon', async () => {
  const noShop = harness({
    activityButtons: { inventory: true, shop: false, cards: true, boosters: true, home: true, tcg: true, arena: true, ascension: true },
  });
  await noShop.service.publish(purchaseOf('card-theme-2026'));
  assert.deepEqual(cardDetails(noShop.sent[0].message).buttons, ['activity:open:home']);

  const off = harness({ contextualButtonsEnabled: false });
  await off.service.publish(purchaseOf('card-theme-2026'));
  assert.deepEqual(cardDetails(off.sent[0].message).buttons, []);

  const inThread = harness();
  inThread.threads.add(ACTIVITY_CHANNEL);
  await inThread.service.publish(purchaseOf('card-theme-2026'));
  assert.deepEqual(cardDetails(inThread.sent[0].message).buttons, []);
});

test('écho boutique anti-spam : même article en cooldown, autre article ou membre autorisé, même requestId dédupliqué', async () => {
  const h = harness();
  const [first, second] = await Promise.all([
    h.service.publish(purchaseOf('role-color', { variantId: 'e74c3c', requestId: 'req-1' })),
    h.service.publish(purchaseOf('role-color', { variantId: 'e74c3c', requestId: 'req-2' })),
  ]);
  assert.deepEqual([first.status, second.status].sort(), ['published', 'skipped']);
  assert.equal(h.sent.length, 1);

  assert.deepEqual(
    await h.service.publish(purchaseOf('role-color', { variantId: 'e74c3c', requestId: 'req-1' })),
    { status: 'skipped', reason: 'duplicate' },
  );
  assert.equal((await h.service.publish(purchaseOf('card-theme-2026', { requestId: 'req-3' }))).status, 'published');
  assert.equal((await h.service.publish(purchaseOf('role-color', { userId: 'u2', variantId: 'e74c3c', requestId: 'req-4' }))).status, 'published');
  assert.equal(h.sent.length, 3);

  h.advance(300_000);
  assert.equal((await h.service.publish(purchaseOf('role-color', { variantId: 'e74c3c', requestId: 'req-5' }))).status, 'published');
  assert.equal(h.sent.length, 4);
});

test('écho boutique non bloquant : salon absent, refus Discord ou erreur inattendue relâchent le cooldown', async () => {
  const noChannel = harness({ channelId: null });
  assert.deepEqual(await noChannel.service.publish(purchaseOf('card-theme-2026')), { status: 'skipped', reason: 'no-channel' });
  assert.deepEqual(noChannel.warnings, []);

  const forbidden = harness();
  forbidden.refusals.set(ACTIVITY_CHANNEL, { ok: false, reason: 'forbidden', detail: 'il me manque *Envoyer des messages*' });
  assert.deepEqual(await forbidden.service.publish(purchaseOf('card-theme-2026', { requestId: 'r1' })), { status: 'skipped', reason: 'channel-unavailable' });
  assert.deepEqual(await forbidden.service.publish(purchaseOf('card-theme-2026', { requestId: 'r2' })), { status: 'skipped', reason: 'channel-unavailable' });
  assert.equal(forbidden.warnings.length, 1);

  forbidden.refusals.clear();
  assert.equal((await forbidden.service.publish(purchaseOf('card-theme-2026', { requestId: 'r3' }))).status, 'published');

  const broken = harness();
  broken.setFail(new Error('Discord 503'));
  assert.deepEqual(await broken.service.publish(purchaseOf('card-theme-2026', { requestId: 'r4' })), { status: 'skipped', reason: 'failed' });
  assert.equal(broken.warnings.length, 1);
  broken.setFail(null);
  assert.equal((await broken.service.publish(purchaseOf('card-theme-2026', { requestId: 'r5' }))).status, 'published');
});

test('ActivityShopService.buyWith publie un écho uniquement sur achat neuf et ne bloque jamais sur une erreur', async () => {
  const published: PublishedShopPurchase[] = [];
  let replayed = false;
  let shouldThrow = false;
  const resetAt = new Date('2026-12-27T23:00:00.000Z');
  const item = findItem('card-theme-2026')!;

  const deps: ActivityShopDeps = {
    shop: {
      ...shopGateway,
      isOpen: async () => true,
      wallet: async () => ({ balance: 1000, packBudget: { spent: 0, remaining: PACK_WEEKLY_BUDGET, limit: PACK_WEEKLY_BUDGET, resetAt } }),
      activeRentals: async () => [],
      activeCardTheme: async () => null,
      ownedCardThemes: async () => [],
      ownedSkinIds: async () => [],
      supportsGradient: () => true,
      purchase: async () => ({
        ok: true,
        replayed,
        item,
        quantity: 1,
        total: item.price,
        wallet: { balance: 250, packBudget: { spent: 0, remaining: PACK_WEEKLY_BUDGET, limit: PACK_WEEKLY_BUDGET, resetAt } },
      }),
    },
    peakHunters: { ...peakHuntersGateway, packStock: async () => ({ sentier: 0, falaise: 0, sommet: 0 }) },
    resolveGuild: async () => null,
    resolveMember: async () => null,
    publishPurchase: async purchase => {
      if (shouldThrow) throw new Error('boom');
      published.push(purchase);
    },
  };

  const bought = await ActivityShopService.buyWith(deps, 'alice', { itemId: 'card-theme-2026', requestId: 'req-buy-1' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(bought.ok, true);
  assert.equal(published.length, 1);
  assert.equal(published[0].item.id, 'card-theme-2026');

  replayed = true;
  const again = await ActivityShopService.buyWith(deps, 'alice', { itemId: 'card-theme-2026', requestId: 'req-buy-1' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(again.ok, true);
  assert.equal(published.length, 1);

  replayed = false;
  shouldThrow = true;
  const resilient = await ActivityShopService.buyWith(deps, 'alice', { itemId: 'card-theme-2026', requestId: 'req-buy-2' });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(resilient.ok, true);
});
