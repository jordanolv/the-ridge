import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expeditionWorld } from '../testing/expedition-fakes';
import type { ExpeditionRun } from '../expedition.types';
import { EXPEDITION_NONCE_WINDOW_MS, ExpeditionPublicationNotSentError, ExpeditionPublicationRefusedError, ExpeditionPublicationService } from './expedition-publication.service';
import { expeditionReturnPayload, type ExpeditionMountainView } from './expedition.view';

const GUILD = 'guild-1';
const ACTIVITY = 'salon-activite';

const MOUNTAIN: ExpeditionMountainView = {
  label: 'Mont Blanc',
  altitude: '4 806 m',
  countries: '🇫🇷 France · 🇮🇹 Italie',
  image: 'https://res.cloudinary.com/demo/image/upload/v1/the-ridge/mountains/mont-blanc.jpg',
  rarity: { label: 'Épique', emoji: '🟪' },
  color: 0x9b59b6,
};

async function settledWorld() {
  const world = expeditionWorld({ random: () => 0.01 });
  const { run } = await world.service.launch(GUILD, 'alice', 'sommet');
  world.clock.now = run.endsAt.getTime();
  await world.service.settleDue();
  return { world, run };
}

function publisher(world: ReturnType<typeof expeditionWorld>, send: (channelId: string, run: ExpeditionRun) => Promise<string>, channelId: string | null = ACTIVITY) {
  const reports: { status: string; error: string }[] = [];
  const service = new ExpeditionPublicationService({
    store: world.store,
    gateway: { send },
    channelId: async () => channelId,
    report: async (_run, outcome) => {
      reports.push({ status: outcome.status, error: outcome.error });
    },
    now: () => world.clock.now,
  });
  return { service, reports };
}

test('annonce du retour : seul le joueur est mentionné, et la mention notifie vraiment', () => {
  const run = { runId: 'a1b2c3', userId: '123456789012345678', category: 'sommet', arrivedNew: true, draw: { fragments: 12, booster: true } } as ExpeditionRun;
  const payload = expeditionReturnPayload(run, MOUNTAIN, true);
  assert.deepEqual(payload.allowedMentions, { parse: [], users: ['123456789012345678'] });
  assert.equal(payload.nonce, 'a1b2c3');
  assert.equal(payload.enforceNonce, true);

  const json = JSON.stringify(payload.components.map(component => component.toJSON()));
  assert.ok(json.includes('<@123456789012345678>'));
  assert.ok(json.includes('Mont Blanc'));
  assert.ok(json.includes(MOUNTAIN.image), 'la montagne est illustrée en clair au retour');
  assert.ok(json.includes('12** fragments TCG'));
  assert.ok(json.includes('1 booster au choix'));
  assert.ok(json.includes('Nouvelle montagne'));
  assert.ok(!json.includes('Réclamer'));
});

test('annonce avant l’ouverture du TCG : les gains sont présentés comme mis de côté', () => {
  const run = { runId: 'x', userId: '1', category: 'sentier', arrivedNew: false, draw: { fragments: 1, booster: false } } as ExpeditionRun;
  const json = JSON.stringify(expeditionReturnPayload(run, MOUNTAIN, false).components.map(component => component.toJSON()));
  assert.ok(json.includes('ouverture de Ridge TCG'));
  assert.ok(json.includes('Déjà dans sa collection'));
  assert.ok(json.includes('1** fragment TCG'));
});

test('publication une seule fois dans le salon d’activité, même si le cron repasse', async () => {
  const { world, run } = await settledWorld();
  const sent: string[] = [];
  const { service } = publisher(world, async (channelId, published) => {
    sent.push(`${channelId}:${published.runId}`);
    return 'message-1';
  });
  assert.equal(await service.publishDue(), 1);
  assert.equal(await service.publishDue(), 0);
  assert.deepEqual(sent, [`${ACTIVITY}:${run.runId}`]);
  const stored = await world.store.find(run.runId);
  assert.equal(stored?.publishStatus, 'published');
  assert.equal(stored?.publishedMessageId, 'message-1');
});

test('Discord injoignable : nouvel essai plus tard avec le même nonce ; refus définitif : signalé sans renvoi', async () => {
  const { world, run } = await settledWorld();
  let attempts = 0;
  const flaky = publisher(world, async () => {
    attempts++;
    if (attempts === 1) throw new Error('réseau');
    return 'message-2';
  });
  assert.equal(await flaky.service.publishDue(), 0);
  assert.equal((await world.store.find(run.runId))?.publishStatus, 'pending');
  world.clock.now += 16_000;
  assert.equal(await flaky.service.publishDue(), 1);
  assert.equal(attempts, 2);

  const second = await settledWorld();
  const refused = publisher(second.world, async () => {
    throw new ExpeditionPublicationRefusedError('Permissions manquantes');
  });
  await refused.service.publishDue();
  second.world.clock.now += 60_000;
  await refused.service.publishDue();
  assert.equal((await second.world.store.find(second.run.runId))?.publishStatus, 'failed');
  assert.deepEqual(refused.reports, [{ status: 'failed', error: 'Permissions manquantes' }]);
});

test('aucun salon d’activité : le retour reste acquis, l’annonce est sautée et signalée une fois', async () => {
  const { world, run } = await settledWorld();
  const { service, reports } = publisher(world, async () => assert.fail('aucun envoi sans salon'), null);
  await service.publishDue();
  await service.publishDue();
  assert.equal((await world.store.find(run.runId))?.publishStatus, 'skipped');
  assert.equal(reports.length, 1);
  assert.deepEqual(world.collection.ids('alice'), [run.draw.mountainId]);
});

test('envoi peut-être reçu puis échecs de préparation : la fenêtre du nonce n’est jamais rouverte, aucun second message', async () => {
  const { world, run } = await settledWorld();
  const calls: string[] = [];
  const { service, reports } = publisher(world, async () => {
    calls.push(calls.length === 0 ? 'réseau' : 'préparation');
    if (calls.length === 1) throw new Error('réponse perdue');
    throw new ExpeditionPublicationNotSentError('salon injoignable');
  });
  for (let elapsed = 0; elapsed <= EXPEDITION_NONCE_WINDOW_MS * 4; elapsed += 16_000) {
    await service.publishDue();
    world.clock.now += 16_000;
  }
  const stored = await world.store.find(run.runId);
  assert.equal(stored?.publishStatus, 'failed');
  assert.ok(calls.length <= Math.ceil(EXPEDITION_NONCE_WINDOW_MS / 16_000) + 1, `${calls.length} tentatives`);
  assert.deepEqual(reports, [{ status: 'failed', error: 'issue de l’envoi inconnue, pas de renvoi' }]);
});

test('bail expiré pendant un envoi : la reprise garde la fenêtre du premier envoi', async () => {
  const { world, run } = await settledWorld();
  const leased = await world.store.claimPublication(run.runId, new Date(world.clock.now), new Date(world.clock.now + 30_000), new Date(world.clock.now - EXPEDITION_NONCE_WINDOW_MS));
  assert.ok(leased);
  world.clock.now += 31_000;
  let sends = 0;
  const { service } = publisher(world, async () => {
    sends++;
    throw new ExpeditionPublicationNotSentError('salon injoignable');
  });
  for (let elapsed = 0; elapsed <= EXPEDITION_NONCE_WINDOW_MS * 3; elapsed += 16_000) {
    await service.publishDue();
    world.clock.now += 16_000;
  }
  assert.equal((await world.store.find(run.runId))?.publishStatus, 'failed');
  assert.ok(sends <= Math.ceil(EXPEDITION_NONCE_WINDOW_MS / 16_000), `${sends} tentatives`);
});
