import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType } from 'discord.js';
import { peakHuntersGateway, type PeakHuntersCardDraw, type PeakHuntersGateway } from '../../../shared/peak-hunters';
import { activityViews } from '../activity-view-catalog';
import { parseLaunchButtonId } from '../activity-views';
import { ActivityExpeditionsService } from './activity-expeditions.service';
import { ExpeditionPublicationService, type ExpeditionPublicationDeps } from './expedition-publication.service';
import { expeditionPublication, type LaunchedExpedition } from './expedition-publication.view';
import { parseExpeditionQuickLaunchId } from './expedition-quick-launch';

interface Json {
  type: number;
  content?: string;
  custom_id?: string;
  components?: Json[];
  items?: { media: { url: string } }[];
}

const flatten = (node: Json): Json[] => [node, ...(node.components ?? []).flatMap(flatten)];
const USER = '444444444444444444';

function card(mountainId: string, overrides: Partial<PeakHuntersCardDraw> = {}): PeakHuntersCardDraw {
  const mountain = peakHuntersGateway.mountainById(mountainId)!;
  return {
    mountainId,
    mountain,
    rarity: mountain.rarity,
    isDuplicate: false,
    fragmentsGained: 0,
    expeditionsAwarded: 0,
    expeditionsSummary: '',
    ...overrides,
  };
}

const discovery: LaunchedExpedition = { userId: USER, tier: 'sommet', cards: [card('Everest')] };
const duplicate: LaunchedExpedition = { userId: USER, tier: 'sentier', cards: [card('Mont_Fuji', { isDuplicate: true, fragmentsGained: 5 })] };

function rendered(expedition: LaunchedExpedition, buttons: boolean) {
  const nodes = flatten(expeditionPublication(expedition, { buttons }).toJSON() as Json);
  return {
    text: nodes.flatMap(node => (node.content ? [node.content] : [])).join('\n'),
    buttons: nodes.filter(node => node.type === ComponentType.Button).map(node => node.custom_id!),
    images: nodes.flatMap(node => node.items?.map(item => item.media.url) ?? []),
  };
}

test('une nouvelle découverte nomme le membre, le tier, la montagne et sa rareté, avec son visuel', () => {
  const { text, images } = rendered(discovery, false);
  assert.match(text, new RegExp(`<@${USER}>`));
  assert.match(text, /Expédition Sommet/);
  assert.match(text, /\*\*Everest\*\*.* · Légendaire/);
  assert.match(text, /✨ Nouvelle découverte/);
  assert.doesNotMatch(text, /Doublon/);
  assert.deepEqual(images, [discovery.cards[0].mountain.image]);
});

test('un doublon affiche les fragments gagnés', () => {
  const { text } = rendered(duplicate, false);
  assert.match(text, /Expédition Sentier/);
  assert.match(text, /\*\*Mont Fuji\*\*/);
  assert.match(text, /🔁 Doublon · \+5 fragments 🧩/);
  assert.doesNotMatch(text, /Nouvelle découverte/);
});

test('une montagne sans visuel est publiée sans galerie', () => {
  const noImage = { ...discovery, cards: [{ ...discovery.cards[0], mountain: { ...discovery.cards[0].mountain, image: '' } }] };
  assert.deepEqual(rendered(noImage, false).images, []);
});

test('le bouton principal relance directement une expédition du même tier, la collection reste un accès secondaire', () => {
  const { buttons } = rendered(discovery, true);
  assert.deepEqual(buttons, ['activity:expedition:sommet', `activity:open:collection?user=${USER}`]);
  assert.equal(parseExpeditionQuickLaunchId(buttons[0]), 'sommet');
  assert.equal(parseLaunchButtonId(buttons[0], activityViews()), null);
  assert.deepEqual(parseLaunchButtonId(buttons[1], activityViews()), { view: 'peak-hunters', params: { user: USER, section: 'collection' } });
  assert.deepEqual(rendered(duplicate, true).buttons[0], 'activity:expedition:sentier');
  assert.deepEqual(rendered(discovery, false).buttons, []);
});

function publisher(overrides: Partial<ExpeditionPublicationDeps> = {}) {
  const sent: { channelId: string; buttons: boolean }[] = [];
  const reports: string[] = [];
  const service = new ExpeditionPublicationService({
    target: async () => ({ channelId: 'salon-activite', contextualButtonsEnabled: true }),
    send: async (channelId, _expedition, { contextualButtonsEnabled }) => {
      sent.push({ channelId, buttons: contextualButtonsEnabled });
      return 'm1';
    },
    report: async (_expedition, outcome) => void reports.push(outcome.status === 'failed' ? `failed: ${outcome.error}` : outcome.status),
    ...overrides,
  });
  return { service, sent, reports };
}

test('la publication part dans le salon résolu avec le réglage des boutons contextuels', async () => {
  const on = publisher();
  assert.deepEqual(await on.service.publish(discovery), { status: 'published', channelId: 'salon-activite', messageId: 'm1' });
  assert.deepEqual(on.sent, [{ channelId: 'salon-activite', buttons: true }]);

  const off = publisher({ target: async () => ({ channelId: 'salon-activite', contextualButtonsEnabled: false }) });
  await off.service.publish(duplicate);
  assert.deepEqual(off.sent, [{ channelId: 'salon-activite', buttons: false }]);
});

test('sans salon autorisé, rien n’est envoyé et le saut est journalisé', async () => {
  const h = publisher({ target: async () => ({ channelId: null, contextualButtonsEnabled: true }) });
  assert.deepEqual(await h.service.publish(discovery), { status: 'skipped' });
  assert.deepEqual(h.sent, []);
  assert.deepEqual(h.reports, ['skipped']);
});

test('une panne Discord ou de configuration est journalisée sans jamais rejeter', async () => {
  const discordDown = publisher({
    send: async () => {
      throw new Error('Missing Access');
    },
  });
  assert.deepEqual(await discordDown.service.publish(discovery), { status: 'failed', channelId: 'salon-activite', error: 'Missing Access' });
  assert.deepEqual(discordDown.reports, ['failed: Missing Access']);

  const configDown = publisher({
    target: async () => {
      throw new Error('Mongo indisponible');
    },
    report: async () => {
      throw new Error('journal indisponible');
    },
  });
  assert.equal((await configDown.service.publish(discovery)).status, 'failed');
});

function launchingGateway(alreadyCommitted: boolean): PeakHuntersGateway {
  return {
    ...peakHuntersGateway,
    launchExpedition: async (_userId, tier) => ({
      ok: true as const,
      alreadyCommitted,
      tier,
      cards: [discovery.cards[0]],
      tickets: { sentier: 0, falaise: 0, sommet: 0 },
      fragments: 0,
      totalUnlocked: 1,
    }),
  };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test('une expédition validée est publiée une fois, après le tirage', async () => {
  const published: LaunchedExpedition[] = [];
  const result = await ActivityExpeditionsService.launch(USER, { tier: 'sommet', requestId: 'exp-request-01' }, launchingGateway(false), async expedition => {
    published.push(expedition);
  });
  await settle();

  assert.equal(result.ok, true);
  assert.deepEqual(published, [{ userId: USER, tier: 'sommet', cards: discovery.cards }]);
});

test('une requête rejouée ne republie pas l’expédition', async () => {
  const published: LaunchedExpedition[] = [];
  const result = await ActivityExpeditionsService.launch(USER, { tier: 'sommet', requestId: 'exp-request-01' }, launchingGateway(true), async expedition => {
    published.push(expedition);
  });
  await settle();

  assert.equal(result.ok, true);
  assert.equal(result.ok && result.replayed, true);
  assert.deepEqual(published, []);
});

test('une publication qui plante, même de façon synchrone, ne fait pas échouer l’expédition', async () => {
  const errors: unknown[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => void errors.push(args);
  try {
    const sync = await ActivityExpeditionsService.launch(USER, { tier: 'sommet', requestId: 'exp-request-02' }, launchingGateway(false), () => {
      throw new Error('client Discord absent');
    });
    const rejected = await ActivityExpeditionsService.launch(USER, { tier: 'sommet', requestId: 'exp-request-03' }, launchingGateway(false), async () => {
      throw new Error('Discord indisponible');
    });
    await settle();

    assert.equal(sync.ok, true);
    assert.equal(rejected.ok, true);
    assert.equal(errors.length, 2);
  } finally {
    console.error = original;
  }
});

const batchOfFive: LaunchedExpedition = {
  userId: USER,
  tier: 'sentier',
  cards: [
    card('Mont_Fuji', { isDuplicate: true, fragmentsGained: 5 }),
    card('V%C3%A9suve'),
    card('Everest'),
    card('Mont_Fuji', { isDuplicate: true, fragmentsGained: 5, expeditionsAwarded: 1 }),
    card('Mont_Fuji', { isDuplicate: true, fragmentsGained: 5 }),
  ],
};

test('un lot tient en une seule carte : découvertes en tête par rareté, doublons et fragments agrégés, visuel de la meilleure', () => {
  const { text, images, buttons } = rendered(batchOfFive, true);
  assert.match(text, /5 expéditions Sentier/);
  assert.match(text, new RegExp(`<@${USER}> revient de 5 expéditions`));
  assert.match(text, /✨ \*\*2 nouvelles découvertes\*\*/);
  assert.ok(text.indexOf('**Everest**') < text.indexOf('**Vésuve**'), 'la légendaire passe avant la commune');
  assert.match(text, /🔁 3 doublons · \+15 fragments 🧩 · 🗺️ \+1 expédition/);
  assert.deepEqual(images, [peakHuntersGateway.mountainById('Everest')!.image]);
  assert.deepEqual(buttons, ['activity:expedition:sentier', `activity:open:collection?user=${USER}`]);
});

test('un lot sans nouveauté met en avant son meilleur tirage', () => {
  const allDuplicates = { ...batchOfFive, cards: batchOfFive.cards.filter(c => c.isDuplicate) };
  const { text } = rendered(allDuplicates, false);
  assert.match(text, /Meilleur tirage : .*\*\*Mont Fuji\*\*/);
  assert.doesNotMatch(text, /nouvelle découverte/);
});

function batchGateway(stock: number, calls: { count?: number }[]): PeakHuntersGateway {
  return {
    ...peakHuntersGateway,
    launchExpedition: async (_userId, tier, options) => {
      calls.push({ count: options?.count });
      const count = options?.count ?? 1;
      if (count > stock) return { ok: false as const, reason: 'no-ticket' as const };
      stock -= count;
      return {
        ok: true as const,
        alreadyCommitted: false,
        tier,
        cards: batchOfFive.cards.slice(0, count),
        tickets: { sentier: stock, falaise: 0, sommet: 0 },
        fragments: 3,
        totalUnlocked: 12,
      };
    },
  };
}

test('count = 1 par défaut : réponse compatible avec un seul tirage', async () => {
  const calls: { count?: number }[] = [];
  const result = await ActivityExpeditionsService.launch(USER, { tier: 'sentier', requestId: 'exp-single-01' }, batchGateway(7, calls));
  assert.deepEqual(calls, [{ count: 1 }]);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.card.id, 'Mont_Fuji');
  assert.deepEqual(result.cards.map(c => c.id), ['Mont_Fuji']);
  assert.deepEqual(result.batch, { count: 1, discoveries: 0, duplicates: 1, fragmentsGained: 5, expeditionsAwarded: 0 });
  assert.equal(result.tickets.sentier, 6);
});

test('count = 5 : un seul tirage atomique, le récapitulatif du lot et une seule publication synthétique', async () => {
  const calls: { count?: number }[] = [];
  const published: LaunchedExpedition[] = [];
  const result = await ActivityExpeditionsService.launch(USER, { tier: 'sentier', requestId: 'exp-batch-01', count: 5 }, batchGateway(7, calls), async expedition => {
    published.push(expedition);
  });
  await settle();

  assert.deepEqual(calls, [{ count: 5 }]);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.card.id, 'Everest');
  assert.equal(result.cards.length, 5);
  assert.deepEqual(result.batch, { count: 5, discoveries: 2, duplicates: 3, fragmentsGained: 15, expeditionsAwarded: 1 });
  assert.equal(result.tickets.sentier, 2);
  assert.equal(published.length, 1);
  assert.equal(published[0].cards.length, 5);
});

test('un lot plus grand que le stock est refusé sans tirage ni publication', async () => {
  const published: LaunchedExpedition[] = [];
  const result = await ActivityExpeditionsService.launch(USER, { tier: 'sentier', requestId: 'exp-batch-02', count: 5 }, batchGateway(3, []), async expedition => {
    published.push(expedition);
  });
  await settle();
  assert.deepEqual(result, { ok: false, reason: 'no-ticket' });
  assert.deepEqual(published, []);
});
