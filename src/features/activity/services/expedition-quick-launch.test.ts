import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags } from 'discord.js';
import { peakHuntersGateway, type PeakHuntersGateway } from '../../../shared/peak-hunters';
import { ActivityExpeditionsService } from './activity-expeditions.service';
import type { ExpeditionPublicationOutcome } from './expedition-publication.service';
import type { LaunchedExpedition } from './expedition-publication.view';
import {
  ExpeditionQuickLaunch,
  expeditionQuickLaunchId,
  parseExpeditionQuickLaunchId,
  QUICK_LAUNCH_MESSAGES,
  type ExpeditionQuickLaunchInteraction,
} from './expedition-quick-launch';

const ACTIVITY_CHANNEL = 'salon-activite';

function ticketsGateway(stock: { sentier: number }, requests: string[]): PeakHuntersGateway {
  return {
    ...peakHuntersGateway,
    launchExpedition: async (_userId, tier, options) => {
      requests.push(`${tier}:${options?.requestId}:${options?.origin}:${options?.count}`);
      await new Promise(resolve => setImmediate(resolve));
      if (stock.sentier < 1) return { ok: false as const, reason: 'no-ticket' as const };
      stock.sentier -= 1;
      const everest = peakHuntersGateway.mountainById('Everest')!;
      return {
        ok: true as const,
        alreadyCommitted: false,
        tier,
        cards: [{ mountainId: everest.id, mountain: everest, rarity: everest.rarity, isDuplicate: false, fragmentsGained: 0, expeditionsAwarded: 0, expeditionsSummary: '' }],
        tickets: { sentier: stock.sentier, falaise: 0, sommet: 0 },
        fragments: 0,
        totalUnlocked: 1,
      };
    },
  };
}

function harness(tickets: number, outcome: (channelId: string) => ExpeditionPublicationOutcome = channelId => ({ status: 'published', channelId, messageId: 'm1' })) {
  const stock = { sentier: tickets };
  const requests: string[] = [];
  const published: LaunchedExpedition[] = [];
  const gateway = ticketsGateway(stock, requests);
  const quickLaunch = new ExpeditionQuickLaunch({
    draw: (userId, tier, requestId) => ActivityExpeditionsService.draw(userId, { tier, requestId, origin: 'discord' }, gateway),
    publish: async expedition => {
      published.push(expedition);
      return outcome(ACTIVITY_CHANNEL);
    },
    tierLabel: tier => peakHuntersGateway.tierMeta(tier).label,
  });
  return { quickLaunch, stock, requests, published };
}

function click(id: string, { channelId = ACTIVITY_CHANNEL, customId = expeditionQuickLaunchId('sentier'), userId = 'alice' } = {}) {
  const events: string[] = [];
  const interaction: ExpeditionQuickLaunchInteraction = {
    id,
    customId,
    channelId,
    user: { id: userId },
    reply: async options => void events.push(`reply${options.flags === MessageFlags.Ephemeral ? ':ephemeral' : ''}:${options.content}`),
    deferReply: async options => void events.push(`defer${options.flags === MessageFlags.Ephemeral ? ':ephemeral' : ''}`),
    editReply: async options => void events.push(`edit:${options.content}`),
    deleteReply: async () => void events.push('delete'),
  };
  return { interaction, events };
}

test('identifiant court par tier, refusé pour un tier inconnu', () => {
  assert.equal(expeditionQuickLaunchId('falaise'), 'activity:expedition:falaise');
  assert.ok(expeditionQuickLaunchId('sommet').length <= 100);
  assert.equal(parseExpeditionQuickLaunchId('activity:expedition:sommet'), 'sommet');
  assert.equal(parseExpeditionQuickLaunchId('activity:expedition:diamant'), null);
  assert.equal(parseExpeditionQuickLaunchId('activity:open:expeditions'), null);
});

test('clic dans le salon d’activité : tirage direct, publication publique avec le même bouton, aucune réponse privée qui traîne', async () => {
  const h = harness(2);
  const { interaction, events } = click('1300000000000000001');
  await h.quickLaunch.handle(interaction);

  assert.deepEqual(h.requests, ['sentier:discord-1300000000000000001:discord:1']);
  assert.equal(h.stock.sentier, 1);
  assert.equal(h.published.length, 1);
  assert.deepEqual(events, ['defer:ephemeral', 'delete']);
});

test('clic ailleurs que dans le salon publié : accusé privé qui renvoie vers la publication', async () => {
  const h = harness(2);
  const { interaction, events } = click('1300000000000000002', { channelId: 'autre-salon' });
  await h.quickLaunch.handle(interaction);

  assert.equal(events[0], 'defer:ephemeral');
  assert.match(events[1], /^edit:🧭 Expédition Sentier · ✨ Nouvelle montagne : \*\*Everest\*\*/);
  assert.match(events[1], new RegExp(`Publiée dans <#${ACTIVITY_CHANNEL}>`));
});

test('sans publication possible, le résultat reste visible en privé', async () => {
  const h = harness(1, () => ({ status: 'skipped' }));
  const { interaction, events } = click('1300000000000000003');
  await h.quickLaunch.handle(interaction);

  assert.match(events[1], /Everest/);
  assert.doesNotMatch(events[1], /Publiée/);
});

test('sans ticket du tier : réponse éphémère claire, rien n’est tiré ni publié', async () => {
  const h = harness(0);
  const { interaction, events } = click('1300000000000000004');
  await h.quickLaunch.handle(interaction);

  assert.deepEqual(events, ['defer:ephemeral', `edit:${QUICK_LAUNCH_MESSAGES.noTicket('Sentier')}`]);
  assert.match(QUICK_LAUNCH_MESSAGES.noTicket('Sentier'), /^Tu n’as plus de ticket Sentier/);
  assert.deepEqual(h.published, []);
});

test('double clic : le second est refusé en privé tant que le premier tire, un seul ticket dépensé', async () => {
  const h = harness(5);
  const first = click('1300000000000000005');
  const second = click('1300000000000000006');
  await Promise.all([h.quickLaunch.handle(first.interaction), h.quickLaunch.handle(second.interaction)]);

  assert.equal(h.stock.sentier, 4);
  assert.equal(h.published.length, 1);
  assert.deepEqual(second.events, [`reply:ephemeral:${QUICK_LAUNCH_MESSAGES.busy}`]);

  const third = click('1300000000000000007');
  await h.quickLaunch.handle(third.interaction);
  assert.equal(h.stock.sentier, 3);
});

test('deux membres différents peuvent enchaîner en même temps depuis la même publication', async () => {
  const h = harness(5);
  const alice = click('1300000000000000008');
  const bob = click('1300000000000000009', { userId: 'bob' });
  await Promise.all([h.quickLaunch.handle(alice.interaction), h.quickLaunch.handle(bob.interaction)]);
  assert.equal(h.published.length, 2);
});

test('un bouton d’un tier inconnu répond en privé sans rien tirer', async () => {
  const h = harness(5);
  const { interaction, events } = click('1300000000000000010', { customId: 'activity:expedition:diamant' });
  await h.quickLaunch.handle(interaction);
  assert.deepEqual(events, [`reply:ephemeral:${QUICK_LAUNCH_MESSAGES.outdated}`]);
  assert.deepEqual(h.requests, []);
});

test('un tirage qui plante libère le verrou et prévient le membre', async () => {
  const errors: unknown[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => void errors.push(args);
  try {
    let attempts = 0;
    const quickLaunch = new ExpeditionQuickLaunch({
      draw: async () => {
        attempts += 1;
        throw new Error('Mongo indisponible');
      },
      publish: async () => ({ status: 'skipped' }),
      tierLabel: () => 'Sentier',
    });
    const first = click('1300000000000000011');
    await quickLaunch.handle(first.interaction);
    await quickLaunch.handle(click('1300000000000000012').interaction);

    assert.deepEqual(first.events, ['defer:ephemeral', `edit:${QUICK_LAUNCH_MESSAGES.failed}`]);
    assert.equal(attempts, 2);
    assert.equal(errors.length, 2);
  } finally {
    console.error = original;
  }
});
