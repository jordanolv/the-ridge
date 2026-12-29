import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXPEDITION_PRIVATE_TTL_MS } from '../expedition.types';
import { expeditionWorld } from '../testing/expedition-fakes';
import { expeditionEntryCard, launchExpeditionCard, type ExpeditionCardDeps } from './expedition-cards';
import { blurredMountainImage, expeditionLaunchId, progressBar } from './expedition.view';

const GUILD = 'guild-1';
const IMAGE = 'https://res.cloudinary.com/demo/image/upload/v1/the-ridge/mountains/everest.jpg';

function cards(world: ReturnType<typeof expeditionWorld>): ExpeditionCardDeps {
  return {
    service: world.service,
    mountain: id => ({ label: id, altitude: '1 000 m', countries: '', image: IMAGE, rarity: { label: 'Rare', emoji: '🟦' }, color: 0x3498db }),
    rarityLabel: rarity => ({ label: rarity, emoji: '•' }),
    now: () => world.clock.now,
  };
}

const json = (components: { toJSON(): unknown }[]) => JSON.stringify(components.map(component => component.toJSON()));

test('Refuge, premier clic : le choix des trois catégories, chacune lance en un clic, la carte reste', async () => {
  const world = expeditionWorld();
  const card = await expeditionEntryCard(cards(world), GUILD, 'alice');
  assert.equal(card.expiresAfterMs, null);
  const rendered = json(card.components);
  for (const category of ['sentier', 'falaise', 'sommet'] as const) assert.ok(rendered.includes(expeditionLaunchId(category)), category);
  assert.ok(rendered.includes('4 h') && rendered.includes('8 h') && rendered.includes('24 h'));
});

test('deuxième clic : départ et suivi privé illustré, effacé après 10 s', async () => {
  const world = expeditionWorld();
  const started = await launchExpeditionCard(cards(world), GUILD, 'alice', 'falaise');
  assert.equal(started.expiresAfterMs, EXPEDITION_PRIVATE_TTL_MS);
  assert.ok(json(started.components).includes('C’est parti'));
  assert.equal((await world.service.active(GUILD, 'alice'))?.category, 'falaise');
});

test('reclic pendant l’expédition : barre de progression, temps restant, destination floutée, effacé après 10 s', async () => {
  const world = expeditionWorld();
  const { run } = await world.service.launch(GUILD, 'alice', 'sentier');
  world.clock.now = run.startedAt.getTime() + 60 * 60_000;

  const card = await expeditionEntryCard(cards(world), GUILD, 'alice');
  assert.equal(card.expiresAfterMs, 10_000);
  const rendered = json(card.components);
  assert.ok(rendered.includes(progressBar(0.25)), 'un quart du chemin après 1 h sur 4 h');
  assert.ok(rendered.includes('Temps restant : **3 h**'));
  assert.ok(rendered.includes(blurredMountainImage(IMAGE)));
  assert.ok(!rendered.includes(`"${IMAGE}"`), 'la montagne n’apparaît pas en clair avant le retour');
  assert.ok(rendered.includes(`<t:${Math.floor(run.endsAt.getTime() / 1000)}:R>`));
  assert.ok(rendered.includes('Ce message s’efface'));

  const again = await launchExpeditionCard(cards(world), GUILD, 'alice', 'sommet');
  assert.ok(json(again.components).includes('Expédition Sentier en cours'), 'un bouton de catégorie resté affiché ne lance pas une seconde expédition');
  assert.equal(world.store.runs.size, 1);
});

test('progression bornée et image floutée seulement chez Cloudinary', () => {
  assert.equal(progressBar(-1), `${'▱'.repeat(12)} 0 %`);
  assert.equal(progressBar(2), `${'▰'.repeat(12)} 100 %`);
  assert.ok(blurredMountainImage(IMAGE).includes('/image/upload/e_blur:'));
  assert.equal(blurredMountainImage('https://exemple.test/a.jpg'), 'https://exemple.test/a.jpg');
});
