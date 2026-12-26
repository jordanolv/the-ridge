import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TCG_ILLUSTRATION_CONSENT_VERSION, type TcgIllustrationPlan } from '../tcg-illustration.types';
import { TCG_RARITIES, type TcgCardView, type TcgSetView } from '../tcg.types';
import { FakeIllustrationProvider, FAKE_PHOTO, fakeIllustrationImages, MemoryIllustrationCards, MemoryTcgIllustrationStore } from '../testing/tcg-illustration-fakes';
import {
  TcgIllustrationBatchesService,
  TCG_ILLUSTRATION_LEASE_MS,
  TCG_ILLUSTRATION_MAX_CANCEL_ATTEMPTS,
  TCG_ILLUSTRATION_POLL_MS,
} from './tcg-illustration-batches.service';
import { buildIllustrationPrompt, expandIllustrationPlan } from './tcg-illustration.plan';
import { TcgIllustrationProviderError, unavailableIllustrationProvider, type TcgIllustrationProvider } from './tcg-illustration.provider';
import { defaultIllustrationCatalog, defaultIllustrationGeneration } from './tcg-illustration.rules';
import { TcgIllustrationStudioService } from './tcg-illustration-studio.service';

const GUILD = 'guilde-fictive';
const ADMIN = '100000000000000001';
const ALICE = '200000000000000002';
const BOB = '300000000000000003';

function world(provider: TcgIllustrationProvider = new FakeIllustrationProvider()) {
  let now = new Date('2026-12-25T10:00:00Z').getTime();
  const clock = () => new Date(now);
  const store = new MemoryTcgIllustrationStore(clock);
  const cards = new MemoryIllustrationCards();
  const warnings: string[] = [];
  const warn = async (message: string) => void warnings.push(message);
  let ids = 0;
  const studio = new TcgIllustrationStudioService({ store, provider, images: fakeIllustrationImages, cards, now: clock, warn });
  const batches = new TcgIllustrationBatchesService({
    store,
    provider,
    images: fakeIllustrationImages,
    newId: () => `soumission-${++ids}`,
    now: clock,
    warn,
  });
  return { store, cards, studio, batches, provider: provider as FakeIllustrationProvider, warnings, advance: (ms: number) => (now += ms) };
}

async function withMember(w: ReturnType<typeof world>, memberId: string, name: string, photos = 1) {
  const saved = await w.studio.saveSubject(GUILD, ADMIN, { memberId, displayName: name, consent: true, consentVersion: TCG_ILLUSTRATION_CONSENT_VERSION });
  assert.equal(saved.ok, true);
  for (let index = 0; index < photos; index++) assert.equal((await w.studio.addPhoto(GUILD, memberId, FAKE_PHOTO)).ok, true);
}

const plan = (overrides: Partial<TcgIllustrationPlan> = {}): TcgIllustrationPlan => ({
  kind: 'full',
  memberIds: [ALICE],
  sceneIds: ['camp-de-base'],
  outfitIds: [],
  settingIds: [],
  rarities: ['legendary'],
  framings: ['fullArt'],
  variants: 1,
  ...overrides,
});

const data = <T>(result: { ok: true; data: T } | { ok: false; status: number; error: string }): T => {
  if (result.ok === false) assert.fail(`${result.status} ${result.error}`);
  return result.data;
};

async function launch(w: ReturnType<typeof world>, chosen: TcgIllustrationPlan, requestId = 'demande-0001') {
  const estimate = data(await w.studio.estimate(GUILD, chosen));
  return data(await w.studio.createLot(GUILD, ADMIN, { requestId, plan: chosen, confirm: true, expectedTotalUsd: estimate.totalUsd }));
}

async function runUntilReady(w: ReturnType<typeof world>) {
  await w.batches.tick();
  for (const name of w.provider.batches.keys()) w.provider.finish(name);
  w.advance(TCG_ILLUSTRATION_POLL_MS);
  await w.batches.tick();
}

test('illustrations : un membre sans consentement confirmé n’a ni photo ni génération', async () => {
  const w = world();
  assert.equal((await w.studio.addPhoto(GUILD, ALICE, FAKE_PHOTO)).ok, false);
  const refused = await w.studio.saveSubject(GUILD, ADMIN, { memberId: ALICE, displayName: 'Alice', consent: false, consentVersion: TCG_ILLUSTRATION_CONSENT_VERSION });
  assert.deepEqual(refused, { ok: false, status: 400, error: 'Le consentement du membre doit être confirmé' });
  const stale = await w.studio.saveSubject(GUILD, ADMIN, { memberId: ALICE, displayName: 'Alice', consent: true, consentVersion: 'v0' });
  assert.equal(stale.ok, false);
  const estimate = await w.studio.estimate(GUILD, plan());
  assert.deepEqual(estimate, { ok: false, status: 400, error: 'Un membre choisi n’a pas de consentement confirmé' });
  assert.equal(w.store.fileRows.length, 0);
});

test('illustrations : consentement daté et signé, 4 photos au plus, réencodées, suppression complète', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice', 4);
  const subject = (await w.studio.view(GUILD)).subjects[0];
  assert.equal(subject.consent.confirmedBy, ADMIN);
  assert.equal(subject.consent.confirmedAt, '2026-12-25T10:00:00.000Z');
  assert.equal(subject.photos.length, 4);
  assert.ok(subject.photos.every(photo => photo.url.startsWith('/api/activity/admin/tcg/illustrations/files/')));
  assert.ok(w.store.fileRows.every(row => row.data.subarray(0, 10).toString() === 'normalise:'));
  assert.equal((await w.studio.addPhoto(GUILD, ALICE, FAKE_PHOTO)).ok, false);
  assert.equal((await w.studio.addPhoto(GUILD, BOB, FAKE_PHOTO)).ok, false);

  const removed = data(await w.studio.removeSubject(GUILD, ALICE));
  assert.equal(removed.photosDeleted, 4);
  assert.equal(w.store.fileRows.length, 0);
  assert.equal((await w.studio.view(GUILD)).subjects.length, 0);
});

test('illustrations : le catalogue se modifie en patch strict, modèle et tarifs compris', async () => {
  const w = world();
  assert.equal((await w.studio.saveCatalog(GUILD, { inconnu: 1 })).ok, false);
  assert.equal((await w.studio.saveCatalog(GUILD, { scenes: [{ label: 'Bivouac', prompt: 'bivouac' }, { id: 'bivouac', label: 'Doublon', prompt: 'x' }] })).ok, false);
  const saved = data(
    await w.studio.saveCatalog(GUILD, {
      theme: 'Thème fictif',
      scenes: [{ label: 'Bivouac étoilé', prompt: 'bivouac sous les étoiles' }],
      generation: { model: 'gemini-nano-banana-3', imageSize: '2K', pricing: { imageOutputPerMillion: 20 } },
    }),
  );
  assert.equal(saved.catalog.theme, 'Thème fictif');
  assert.deepEqual(saved.catalog.scenes, [{ id: 'bivouac-etoile', label: 'Bivouac étoilé', prompt: 'bivouac sous les étoiles', enabled: true }]);
  assert.equal(saved.generation.imageSize, '2K');
  assert.equal(saved.generation.pricing.imageOutputPerMillion, 20);
  assert.equal(saved.generation.pricing.inputPerMillion, 0.75);
  assert.equal((await w.studio.saveCatalog(GUILD, { generation: { model: 'pas un modèle !' } })).ok, false);
});

test('illustrations : estimation transparente, lot pilote réparti entre les membres, plafond par lot', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice', 2);
  await withMember(w, BOB, 'Bob', 1);
  data(await w.studio.addStyleReference(GUILD, FAKE_PHOTO));

  const full = data(await w.studio.estimate(GUILD, plan({ memberIds: [ALICE, BOB], sceneIds: ['camp-de-base', 'sommet-aube'], framings: ['classic', 'fullArt'] })));
  assert.equal(full.imageCount, 8);
  assert.equal(full.combinations, 8);
  assert.equal(full.model, 'gemini-nano-banana-3');
  // Alice : 2 photos + 1 style ; Bob : 1 photo + 1 style. 800 jetons de texte, 1 120 par image de référence, 1 500 de réflexion, 1 120 en sortie (1K).
  const alice = ((800 + 3 * 1120) * 0.75 + 1500 * 3.75 + 1120 * 15) / 1e6;
  const bob = ((800 + 2 * 1120) * 0.75 + 1500 * 3.75 + 1120 * 15) / 1e6;
  assert.equal(full.totalUsd, Math.round((4 * alice + 4 * bob) * 10_000) / 10_000);
  assert.equal(full.billable, true);

  const pilot = data(await w.studio.estimate(GUILD, plan({ kind: 'pilot', memberIds: [ALICE, BOB], sceneIds: ['camp-de-base', 'sommet-aube'], framings: ['classic', 'fullArt'] })));
  assert.equal(pilot.imageCount, 4);
  assert.equal(pilot.combinations, 8);
  const lot = await launch(w, plan({ kind: 'pilot', memberIds: [ALICE, BOB], sceneIds: ['camp-de-base', 'sommet-aube'], framings: ['classic', 'fullArt'] }));
  assert.deepEqual(
    lot.items.map(item => item.memberId),
    [ALICE, BOB, ALICE, BOB],
  );

  await w.studio.saveCatalog(GUILD, { generation: { maxImagesPerLot: 3 } });
  const tooMany = await w.studio.estimate(GUILD, plan({ memberIds: [ALICE, BOB], sceneIds: ['camp-de-base', 'sommet-aube'] }));
  assert.equal(tooMany.ok, false);
  assert.match((tooMany as { error: string }).error, /3 au maximum/);
  assert.equal((await w.studio.estimate(GUILD, plan({ sceneIds: ['inconnue'] }))).ok, false);
});

test('illustrations : la plus grande sélection admise est comptée sans construire ses combinaisons', () => {
  const ids = (prefix: string, count: number) => Array.from({ length: count }, (_, index) => `${prefix}-${index}`);
  const huge: TcgIllustrationPlan = {
    kind: 'pilot',
    memberIds: ids('membre', 50),
    sceneIds: ids('scene', 40),
    outfitIds: ids('tenue', 40),
    settingIds: ids('decor', 40),
    rarities: [...TCG_RARITIES],
    framings: ['classic', 'fullArt'],
    variants: 4,
  };
  const generation = defaultIllustrationGeneration();
  const started = performance.now();
  const pilot = expandIllustrationPlan(huge, generation);
  const full = expandIllustrationPlan({ ...huge, kind: 'full' }, generation);
  assert.ok(performance.now() - started < 50);
  assert.ok(!('error' in pilot));
  assert.equal(pilot.combinations, 204_800_000);
  assert.deepEqual(
    pilot.items.map(item => item.key),
    ['membre-0|scene-0|tenue-0|decor-0|common|classic|1', 'membre-1|scene-0|tenue-0|decor-0|common|classic|1', 'membre-2|scene-0|tenue-0|decor-0|common|classic|1', 'membre-3|scene-0|tenue-0|decor-0|common|classic|1'],
  );
  assert.ok('error' in full);
  assert.match(full.error, /204800000 images demandées : 120 au maximum/);

  const small = expandIllustrationPlan({ ...huge, kind: 'full', memberIds: ['a', 'b'], sceneIds: ['s'], outfitIds: [], settingIds: [], rarities: ['rare'], variants: 2 }, generation);
  assert.ok(!('error' in small));
  assert.deepEqual(
    small.items.map(item => item.key),
    ['a|s|-|-|rare|classic|1', 'a|s|-|-|rare|classic|2', 'a|s|-|-|rare|fullArt|1', 'a|s|-|-|rare|fullArt|2', 'b|s|-|-|rare|classic|1', 'b|s|-|-|rare|classic|2', 'b|s|-|-|rare|fullArt|1', 'b|s|-|-|rare|fullArt|2'],
  );
});

test('illustrations : aucune dépense sans confirmation explicite ni au mauvais montant, un double clic crée un seul lot', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice');
  const estimate = data(await w.studio.estimate(GUILD, plan({ variants: 2 })));
  assert.equal((await w.studio.createLot(GUILD, ADMIN, { requestId: 'demande-0001', plan: plan({ variants: 2 }), expectedTotalUsd: estimate.totalUsd })).ok, false);
  const wrong = await w.studio.createLot(GUILD, ADMIN, { requestId: 'demande-0001', plan: plan({ variants: 2 }), confirm: true, expectedTotalUsd: estimate.totalUsd / 2 });
  assert.equal(wrong.ok, false);
  assert.equal((wrong as { status: number }).status, 409);
  assert.equal(w.store.lotRows.length, 0);

  const input = { requestId: 'demande-0001', plan: plan({ variants: 2 }), confirm: true, expectedTotalUsd: estimate.totalUsd };
  const [first, second] = await Promise.all([w.studio.createLot(GUILD, ADMIN, input), w.studio.createLot(GUILD, ADMIN, input)]);
  assert.equal(data(first).lot.id, data(second).lot.id);
  assert.equal(w.store.lotRows.length, 1);
  assert.equal(w.store.itemRows.length, 2);
  assert.equal(w.provider.created.length, 0, 'la création du lot n’appelle pas le fournisseur');
  assert.equal(data(first).lot.estimate.totalUsd, estimate.totalUsd);
});

test('illustrations : sans fournisseur configuré, estimation possible mais aucun lot lancé', async () => {
  const w = world(unavailableIllustrationProvider);
  await withMember(w, ALICE, 'Alice');
  const estimate = data(await w.studio.estimate(GUILD, plan()));
  const refused = await w.studio.createLot(GUILD, ADMIN, { requestId: 'demande-0001', plan: plan(), confirm: true, expectedTotalUsd: estimate.totalUsd });
  assert.equal((refused as { status: number }).status, 503);
  await w.batches.tick();
});

test('illustrations : le lot part en Batch, une erreur partielle n’empêche pas les autres images, coût réel relevé', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice', 2);
  data(await w.studio.addStyleReference(GUILD, FAKE_PHOTO));
  const lot = await launch(w, plan({ sceneIds: ['camp-de-base', 'refuge'], framings: ['classic', 'fullArt'] }));
  const refugeIds = lot.items.filter(item => item.sceneId === 'refuge').map(item => item.id);
  w.provider.outcomes.set(refugeIds[0], { kind: 'error', message: 'Pas d’image : SAFETY' });

  await w.batches.tick();
  assert.equal(w.provider.created.length, 1);
  const [batch] = w.provider.created;
  assert.equal(batch.model, 'gemini-nano-banana-3');
  assert.equal(batch.requests.length, 4);
  assert.deepEqual(new Set(batch.requests.map(request => request.aspectRatio)), new Set(['5:4', '2:3']));
  assert.ok(batch.requests.every(request => request.references.length === 3 && request.imageSize === '1K'));
  assert.equal((data(await w.studio.lot(GUILD, lot.lot.id))).lot.status, 'running');

  await w.batches.tick();
  assert.equal(w.provider.created.length, 1, 'un second passage ne renvoie rien');
  w.provider.finish('batches/fake-1');
  w.advance(TCG_ILLUSTRATION_POLL_MS);
  await w.batches.tick();

  const after = data(await w.studio.lot(GUILD, lot.lot.id));
  assert.equal(after.lot.counts.ready, 3);
  assert.equal(after.lot.counts.failed, 1);
  assert.equal(after.lot.status, 'review');
  const failed = after.items.find(item => item.status === 'failed')!;
  assert.equal(failed.error, 'Pas d’image : SAFETY');
  const ready = after.items.find(item => item.status === 'ready')!;
  assert.ok(ready.candidate);
  assert.equal(ready.costUsd, Math.round(((1000 * 0.75 + 500 * 3.75 + 1120 * 15) / 1e6) * 10_000) / 10_000);
  assert.equal(after.lot.spentUsd, Math.round(3 * ready.costUsd * 10_000) / 10_000);
});

test('illustrations : une création dont la réponse s’est perdue est retrouvée, jamais renvoyée', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice');
  await launch(w, plan({ variants: 3 }));
  w.provider.loseNextCreateResponse = true;
  await w.batches.tick();
  assert.equal(w.provider.created.length, 1);
  assert.equal(w.store.submissionRows[0].state, 'creating');

  w.advance(TCG_ILLUSTRATION_POLL_MS);
  await w.batches.tick();
  assert.equal(w.provider.created.length, 1, 'retrouvé par son nom, pas recréé');
  assert.equal(w.store.submissionRows[0].state, 'submitted');
  assert.equal(w.store.submissionRows[0].providerName, 'batches/fake-1');
});

test('illustrations : refus définitif du fournisseur ou lot expiré = images en échec, journalisé', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice');
  const first = await launch(w, plan());
  w.provider.failNextCreate = new TcgIllustrationProviderError('Gemini : API key not valid', 400);
  await w.batches.tick();
  assert.equal(data(await w.studio.lot(GUILD, first.lot.id)).items[0].status, 'failed');
  assert.equal(w.warnings.length, 1);

  const second = await launch(w, plan({ sceneIds: ['refuge'] }), 'demande-0002');
  await w.batches.tick();
  w.provider.finish('batches/fake-1', 'expired');
  w.advance(TCG_ILLUSTRATION_POLL_MS);
  await w.batches.tick();
  const expired = data(await w.studio.lot(GUILD, second.lot.id)).items[0];
  assert.equal(expired.status, 'failed');
  assert.match(expired.error!, /expiré/);
});

test('illustrations : validation, régénération individuelle confirmée et sans doublon', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice');
  const lot = await launch(w, plan());
  await runUntilReady(w);
  const [item] = data(await w.studio.lot(GUILD, lot.lot.id)).items;
  const firstCandidate = item.candidate!.id;

  const cost = data(await w.studio.regenerationEstimate(GUILD, item.id));
  assert.equal((await w.studio.regenerate(GUILD, item.id, { attempt: 1, expectedUsd: cost.totalUsd })).ok, false);
  const [again, twice] = await Promise.all([
    w.studio.regenerate(GUILD, item.id, { attempt: 1, confirm: true, expectedUsd: cost.totalUsd }),
    w.studio.regenerate(GUILD, item.id, { attempt: 1, confirm: true, expectedUsd: cost.totalUsd }),
  ]);
  assert.equal(data(again).attempt, 2);
  assert.equal(data(twice).attempt, 2);
  assert.equal(data(again).candidate?.id, firstCandidate, 'l’ancienne image reste visible pendant la génération');

  await w.batches.tick();
  assert.equal(w.provider.created.length, 2);
  assert.equal(w.provider.created[1].requests.length, 1);
  w.provider.finish('batches/fake-2');
  w.advance(TCG_ILLUSTRATION_POLL_MS);
  await w.batches.tick();
  const regenerated = data(await w.studio.lot(GUILD, lot.lot.id)).items[0];
  assert.equal(regenerated.status, 'ready');
  assert.notEqual(regenerated.candidate!.id, firstCandidate);
  assert.equal(w.store.fileRows.filter(row => row.kind === 'candidate').length, 1, 'l’ancienne candidate est effacée');

  assert.equal(data(await w.studio.review(GUILD, item.id, 'approve')).status, 'approved');
  assert.equal(data(await w.studio.review(GUILD, item.id, 'reject')).status, 'rejected');
  assert.equal((await w.studio.review(GUILD, item.id, 'peut-être')).ok, false);
});

const card = (overrides: Partial<TcgCardView>): TcgCardView => ({
  id: 'carte-1',
  setId: 'serie-1',
  number: 1,
  title: 'Carte fictive',
  subtitle: null,
  categoryLabel: 'REF',
  rarity: 'legendary',
  fullArt: true,
  flavorText: '',
  quote: null,
  accentColor: null,
  artistCredit: null,
  imageAssetId: null,
  imageUrl: null,
  imageFocusY: 20,
  customOverlayAssetId: null,
  customOverlayHidesText: false,
  createdAt: '',
  updatedAt: '',
  ...overrides,
});

const set = (status: TcgSetView['status']): TcgSetView => ({
  id: 'serie-1',
  code: 'TRG',
  name: 'Série fictive',
  description: '',
  icon: '',
  accentColor: '#F5C451',
  boosterPrice: null,
  status,
  sortOrder: 0,
  overlays: [],
  cardCount: 1,
  printedTotal: 1,
  createdAt: '',
  updatedAt: '',
});

test('illustrations : association à une carte sans publication, confirmation pour une série publiée, idempotente', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice');
  const lot = await launch(w, plan());
  await runUntilReady(w);
  const [item] = data(await w.studio.lot(GUILD, lot.lot.id)).items;
  w.cards.sets = [set('draft')];
  w.cards.cards = [card({})];

  assert.equal((await w.studio.assign(GUILD, item.id, { cardId: 'carte-1' })).ok, false, 'à valider d’abord');
  await w.studio.review(GUILD, item.id, 'approve');
  const assigned = data(await w.studio.assign(GUILD, item.id, { cardId: 'carte-1' }));
  assert.equal(assigned.item.status, 'assigned');
  assert.equal(assigned.item.assignedCardId, 'carte-1');
  assert.equal(w.cards.cards[0].imageAssetId, assigned.assetId);
  assert.equal(w.cards.sets[0].status, 'draft', 'la série reste en brouillon');
  assert.ok(w.cards.assets.get(assigned.assetId)!.subarray(0, 5).toString() === 'webp:');

  const replay = data(await w.studio.assign(GUILD, item.id, { cardId: 'carte-1' }));
  assert.equal(replay.assetId, assigned.assetId);
  assert.equal(w.cards.uploads, 1);

  w.cards.sets = [set('active')];
  w.cards.cards.push(card({ id: 'carte-2', number: 2 }));
  const live = await w.studio.assign(GUILD, item.id, { cardId: 'carte-2' });
  assert.equal((live as { status: number }).status, 409);
  assert.equal(w.cards.cards[1].imageAssetId, null);
  const confirmed = data(await w.studio.assign(GUILD, item.id, { cardId: 'carte-2', confirmLive: true }));
  assert.equal(w.cards.cards[1].imageAssetId, confirmed.assetId);
  assert.equal(w.cards.sets[0].status, 'active');
});

test('illustrations : retirer un membre annule ses demandes, efface ses images et signale ses cartes', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice');
  await withMember(w, BOB, 'Bob');
  const lot = await launch(w, plan({ memberIds: [ALICE, BOB] }));
  await runUntilReady(w);
  const items = data(await w.studio.lot(GUILD, lot.lot.id)).items;
  const alice = items.find(item => item.memberId === ALICE)!;
  w.cards.sets = [set('draft')];
  w.cards.cards = [card({})];
  await w.studio.review(GUILD, alice.id, 'approve');
  data(await w.studio.assign(GUILD, alice.id, { cardId: 'carte-1' }));
  const queued = await launch(w, plan({ sceneIds: ['refuge'] }), 'demande-0002');

  w.cards.cards.push(card({ id: 'carte-2', number: 2, title: 'Autre carte fictive' }));
  data(await w.studio.assign(GUILD, alice.id, { cardId: 'carte-2' }));

  const removed = data(await w.studio.removeSubject(GUILD, ALICE));
  assert.deepEqual(removed.cardsToReview, [
    { cardId: 'carte-1', label: 'TRG #1 Carte fictive' },
    { cardId: 'carte-2', label: 'TRG #2 Autre carte fictive' },
  ]);
  const afterRemoval = await w.studio.assign(GUILD, alice.id, { cardId: 'carte-1' });
  assert.equal((afterRemoval as { status: number }).status, 409, 'plus aucune association après le retrait');
  assert.equal(removed.candidatesDeleted, 1);
  assert.equal(data(await w.studio.lot(GUILD, queued.lot.id)).items[0].status, 'cancelled');
  assert.ok(w.store.fileRows.every(row => row.ownerKey !== ALICE));
  assert.equal(data(await w.studio.lot(GUILD, lot.lot.id)).items.find(item => item.memberId === BOB)!.candidate !== null, true);
  await w.batches.tick();
  assert.equal(w.provider.created.length, 1, 'rien n’est renvoyé pour le membre retiré');
});

test('illustrations : un collecteur qui perd la course ne supprime pas l’image adoptée par l’autre', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice');
  const lot = await launch(w, plan());
  await w.batches.tick();
  w.provider.finish('batches/fake-1');
  w.advance(TCG_ILLUSTRATION_POLL_MS);
  const updateItem = w.store.updateItem.bind(w.store);
  let raced = false;
  w.store.updateItem = async (guildId, itemId, expected, patch) => {
    if (raced || patch.status !== 'ready') return updateItem(guildId, itemId, expected, patch);
    raced = true;
    await updateItem(guildId, itemId, expected, patch);
    return null;
  };
  await w.batches.tick();
  const [item] = data(await w.studio.lot(GUILD, lot.lot.id)).items;
  assert.equal(item.status, 'ready');
  assert.ok(w.store.fileRows.some(row => row.id === item.candidate!.id), 'la candidate adoptée reste en base');
});

test('illustrations : une régénération oublie l’asset préparé pour l’ancienne image', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice');
  const lot = await launch(w, plan());
  await runUntilReady(w);
  const [item] = data(await w.studio.lot(GUILD, lot.lot.id)).items;
  await w.studio.review(GUILD, item.id, 'approve');
  w.cards.sets = [set('draft')];
  w.cards.cards = [card({})];
  const setCardImage = w.cards.setCardImage.bind(w.cards);
  w.cards.setCardImage = async () => ({ ok: false as const, status: 500, error: 'panne simulée' });
  assert.equal((await w.studio.assign(GUILD, item.id, { cardId: 'carte-1' })).ok, false);
  w.cards.setCardImage = setCardImage;
  const stale = (await w.store.item(GUILD, item.id))!.assignment!.assetId;

  const cost = data(await w.studio.regenerationEstimate(GUILD, item.id));
  data(await w.studio.regenerate(GUILD, item.id, { attempt: 1, confirm: true, expectedUsd: cost.totalUsd }));
  assert.equal((await w.store.item(GUILD, item.id))!.assignment, null);
  await runUntilReady(w);
  await w.studio.review(GUILD, item.id, 'approve');
  const assigned = data(await w.studio.assign(GUILD, item.id, { cardId: 'carte-1' }));
  assert.notEqual(assigned.assetId, stale);
  assert.equal(w.cards.uploads, 2);
});

test('illustrations : un retrait du membre pendant la pose sur la carte annule la pose', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice');
  const lot = await launch(w, plan());
  await runUntilReady(w);
  const [item] = data(await w.studio.lot(GUILD, lot.lot.id)).items;
  await w.studio.review(GUILD, item.id, 'approve');
  w.cards.sets = [set('active')];
  w.cards.cards = [card({})];
  const setCardImage = w.cards.setCardImage.bind(w.cards);
  let removal: Awaited<ReturnType<typeof w.studio.removeSubject>> | null = null;
  w.cards.setCardImage = async (guildId, cardId, assetId) => {
    w.cards.setCardImage = setCardImage;
    removal = await w.studio.removeSubject(GUILD, ALICE);
    return setCardImage(guildId, cardId, assetId);
  };

  const assigned = await w.studio.assign(GUILD, item.id, { cardId: 'carte-1', confirmLive: true });
  assert.equal((assigned as { status: number }).status, 409);
  assert.equal(w.cards.cards[0].imageAssetId, null, 'la carte ne garde pas l’image du membre retiré');
  assert.deepEqual(data(removal!).cardsToReview, []);
});

test('illustrations : une image qui arrive pendant le retrait du membre est quand même effacée', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice');
  const lot = await launch(w, plan());
  await w.batches.tick();
  const stale = await w.store.memberItems(GUILD, ALICE);
  w.provider.finish('batches/fake-1');
  w.advance(TCG_ILLUSTRATION_POLL_MS);
  await w.batches.tick();
  const [arrived] = data(await w.studio.lot(GUILD, lot.lot.id)).items;
  assert.equal(arrived.status, 'ready');

  const memberItems = w.store.memberItems.bind(w.store);
  let calls = 0;
  w.store.memberItems = async (guildId, memberId) => (calls++ === 0 ? stale : memberItems(guildId, memberId));
  const removed = data(await w.studio.removeSubject(GUILD, ALICE));
  assert.equal(removed.candidatesDeleted, 1);
  assert.equal(w.store.fileRows.filter(row => row.kind === 'candidate').length, 0);
  assert.equal((await w.store.item(GUILD, arrived.id))?.status, 'cancelled');
  assert.equal((await w.studio.review(GUILD, arrived.id, 'approve')).ok, false);
});

test('illustrations : annuler un lot arrête la file et le lot fournisseur', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice');
  const lot = await launch(w, plan({ variants: 2 }));
  await w.batches.tick();
  const cancelled = data(await w.studio.cancelLot(GUILD, lot.lot.id));
  assert.equal(cancelled.lot.status, 'cancelled');
  assert.equal(cancelled.lot.counts.cancelled, 2);
  assert.deepEqual(w.provider.cancelled, ['batches/fake-1']);
  w.provider.finish('batches/fake-1');
  w.advance(TCG_ILLUSTRATION_POLL_MS);
  await w.batches.tick();
  assert.equal(w.store.fileRows.filter(row => row.kind === 'candidate').length, 0);

  const [item] = cancelled.items;
  const refused = await w.studio.regenerate(GUILD, item.id, { confirm: true, attempt: item.attempt, expectedUsd: 0 });
  assert.equal((refused as { status: number }).status, 409);
  assert.match((refused as { error: string }).error, /lot a été annulé/);
  assert.equal((await w.studio.regenerationEstimate(GUILD, item.id)).ok, false);
  assert.equal((await w.store.item(GUILD, item.id))?.status, 'cancelled');
});

test('illustrations : une annulation pendant la création du lot annule le lot distant dès qu’il a un nom', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice');
  const lot = await launch(w, plan());
  w.provider.duringCreate = async () => {
    const cancelled = data(await w.studio.cancelLot(GUILD, lot.lot.id));
    assert.equal(cancelled.remoteCancel, 'pending');
  };
  await w.batches.tick();
  assert.deepEqual(w.provider.cancelled, ['batches/fake-1']);
  assert.equal(w.store.submissionRows[0].state, 'cancelled');
  assert.equal(w.store.submissionRows[0].providerName, 'batches/fake-1');
  assert.equal(data(await w.studio.lot(GUILD, lot.lot.id)).remoteCancel, null);
  w.advance(TCG_ILLUSTRATION_POLL_MS);
  await w.batches.tick();
  assert.equal(w.provider.created.length, 1);
});

test('illustrations : un envoi plus long que le bail ne laisse jamais un second lot distant sans suivi', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice');
  const lot = await launch(w, plan());
  w.provider.duringCreate = async () => {
    w.advance(TCG_ILLUSTRATION_LEASE_MS + 1);
    await w.batches.tick();
  };
  await w.batches.tick();
  assert.equal(w.provider.created.length, 2, 'le second passage n’a pas encore vu le premier lot');
  assert.equal(w.store.submissionRows[0].providerName, 'batches/fake-2');
  assert.deepEqual(w.provider.cancelled, ['batches/fake-1'], 'le doublon est annulé');
  await runUntilReady(w);
  assert.equal(data(await w.studio.lot(GUILD, lot.lot.id)).items[0].status, 'ready');
});

test('illustrations : une annulation refusée par le fournisseur est réessayée, puis signalée si elle n’aboutit jamais', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice');
  const lot = await launch(w, plan());
  await w.batches.tick();
  w.provider.failNextCancel = new TcgIllustrationProviderError('délai dépassé', 503);
  const cancelled = data(await w.studio.cancelLot(GUILD, lot.lot.id));
  assert.equal(cancelled.lot.status, 'cancelled');
  assert.equal(cancelled.remoteCancel, 'pending');
  assert.equal(w.warnings.length, 1);
  w.advance(TCG_ILLUSTRATION_POLL_MS);
  await w.batches.tick();
  assert.deepEqual(w.provider.cancelled, ['batches/fake-1']);
  assert.equal(data(await w.studio.lot(GUILD, lot.lot.id)).remoteCancel, null);

  const second = await launch(w, plan({ sceneIds: ['refuge'] }), 'demande-0002');
  await w.batches.tick();
  w.provider.cancelBatch = async () => {
    throw new TcgIllustrationProviderError('indisponible', 500);
  };
  data(await w.studio.cancelLot(GUILD, second.lot.id));
  for (let attempt = 0; attempt < TCG_ILLUSTRATION_MAX_CANCEL_ATTEMPTS; attempt++) {
    w.advance(30 * 60_000);
    await w.batches.tick();
  }
  assert.equal(data(await w.studio.lot(GUILD, second.lot.id)).remoteCancel, 'unconfirmed');
  assert.match(w.warnings.at(-1)!, /Google AI Studio/);
});

test('illustrations : le texte envoyé garde la ressemblance et interdit cadres, textes et effets', () => {
  const catalog = defaultIllustrationCatalog();
  const prompt = buildIllustrationPrompt({
    catalog,
    scene: catalog.scenes[0],
    outfit: catalog.outfits[0],
    setting: null,
    rarity: 'legendary',
    framing: 'fullArt',
    member: { photoCount: 2 },
    styleReferenceCount: 1,
    variant: 1,
  });
  assert.match(prompt, /Preserve their likeness faithfully/);
  assert.match(prompt, /first 2 reference photos/);
  assert.match(prompt, /last 1 reference image is a style reference only/);
  assert.match(prompt, /Painterly mountain artwork/);
  assert.match(prompt, /aspect ratio 2:3/);
  assert.match(prompt, /no card frame, no border/);
  assert.match(prompt, /no text, no letters/);
  assert.match(prompt, /no holographic, foil/);
  assert.doesNotMatch(prompt, /Alice/, 'le nom du membre n’est pas envoyé');
});

test('illustrations : une régénération garde le modèle, la taille et le tarif figés du lot', async () => {
  const w = world();
  await withMember(w, ALICE, 'Alice');
  const lot = await launch(w, plan());
  await runUntilReady(w);
  await w.studio.saveCatalog(GUILD, { generation: { model: 'gemini-autre-modele', imageSize: '4K', pricing: { imageOutputPerMillion: 100 } } });
  const [item] = lot.items;
  const cost = data(await w.studio.regenerationEstimate(GUILD, item.id));
  assert.equal(cost.totalUsd, lot.lot.estimate.totalUsd);
  assert.equal(cost.model, 'gemini-nano-banana-3');
  data(await w.studio.regenerate(GUILD, item.id, { attempt: 1, confirm: true, expectedUsd: cost.totalUsd }));
  await w.batches.tick();
  assert.equal(w.provider.created[1].model, 'gemini-nano-banana-3');
  assert.equal(w.provider.created[1].requests[0].imageSize, '1K');
});
