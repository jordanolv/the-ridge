import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType } from 'discord.js';
import { peakHuntersGateway, type PeakHuntersCardDraw, type PeakHuntersGateway } from '../../../shared/peak-hunters';
import { activityViews } from '../activity-view-catalog';
import { parseLaunchButtonId } from '../activity-views';
import { ActivityExpeditionsService } from './activity-expeditions.service';
import { ExpeditionPublicationService, type ExpeditionPublicationDeps } from './expedition-publication.service';
import { expeditionPublication, type LaunchedExpedition } from './expedition-publication.view';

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

const discovery: LaunchedExpedition = { userId: USER, tier: 'sommet', card: card('Everest') };
const duplicate: LaunchedExpedition = { userId: USER, tier: 'sentier', card: card('Mont_Fuji', { isDuplicate: true, fragmentsGained: 5 }) };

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
  assert.deepEqual(images, [discovery.card.mountain.image]);
});

test('un doublon affiche les fragments gagnés', () => {
  const { text } = rendered(duplicate, false);
  assert.match(text, /Expédition Sentier/);
  assert.match(text, /\*\*Mont Fuji\*\*/);
  assert.match(text, /🔁 Doublon · \+5 fragments 🧩/);
  assert.doesNotMatch(text, /Nouvelle découverte/);
});

test('une montagne sans visuel est publiée sans galerie', () => {
  const noImage = { ...discovery, card: { ...discovery.card, mountain: { ...discovery.card.mountain, image: '' } } };
  assert.deepEqual(rendered(noImage, false).images, []);
});

test('les boutons rapides ouvrent les expéditions et la collection du membre via des identifiants courts', () => {
  const { buttons } = rendered(discovery, true);
  assert.deepEqual(buttons, ['activity:open:expeditions', `activity:open:collection?user=${USER}`]);
  assert.deepEqual(parseLaunchButtonId(buttons[0], activityViews()), { view: 'peak-hunters', params: { section: 'expeditions' } });
  assert.deepEqual(parseLaunchButtonId(buttons[1], activityViews()), { view: 'peak-hunters', params: { user: USER, section: 'collection' } });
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
      cards: [discovery.card],
      tickets: { sentier: 0, falaise: 0, sommet: 0 },
      fragments: 0,
      totalUnlocked: 1,
    }),
  };
}

const settle = () => new Promise(resolve => setImmediate(resolve));

test('une expédition validée est publiée une fois, après le tirage', async () => {
  const published: LaunchedExpedition[] = [];
  const result = await ActivityExpeditionsService.launch(USER, 'sommet', 'exp-request-01', launchingGateway(false), async expedition => {
    published.push(expedition);
  });
  await settle();

  assert.equal(result.ok, true);
  assert.deepEqual(published, [{ userId: USER, tier: 'sommet', card: discovery.card }]);
});

test('une requête rejouée ne republie pas l’expédition', async () => {
  const published: LaunchedExpedition[] = [];
  const result = await ActivityExpeditionsService.launch(USER, 'sommet', 'exp-request-01', launchingGateway(true), async expedition => {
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
    const sync = await ActivityExpeditionsService.launch(USER, 'sommet', 'exp-request-02', launchingGateway(false), () => {
      throw new Error('client Discord absent');
    });
    const rejected = await ActivityExpeditionsService.launch(USER, 'sommet', 'exp-request-03', launchingGateway(false), async () => {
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
