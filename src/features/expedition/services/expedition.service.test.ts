import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_EXPEDITION_RULES } from '../expedition.types';
import { expeditionWorld } from '../testing/expedition-fakes';
import { expeditionReceipt } from './expedition.service';

const GUILD = 'guild-1';
const HOUR = 3_600_000;

test('une seule expédition active : des départs simultanés n’en créent qu’une, les autres voient celle en cours', async () => {
  const world = expeditionWorld();
  const launches = await Promise.all([
    world.service.launch(GUILD, 'alice', 'sentier'),
    world.service.launch(GUILD, 'alice', 'sommet'),
    world.service.launch(GUILD, 'alice', 'falaise'),
  ]);
  assert.equal(launches.filter(launch => launch.status === 'started').length, 1);
  const started = launches.find(launch => launch.status === 'started')!;
  for (const launch of launches) assert.equal(launch.run.runId, started.run.runId);
  assert.equal(world.store.runs.size, 1);
});

test('le départ fige le tirage et l’heure de retour ; un autre membre part de son côté', async () => {
  const world = expeditionWorld();
  const alice = await world.service.launch(GUILD, 'alice', 'falaise');
  const bob = await world.service.launch(GUILD, 'bob', 'sentier');
  assert.equal(alice.status, 'started');
  assert.equal(bob.status, 'started');
  assert.equal(alice.run.endsAt.getTime() - alice.run.startedAt.getTime(), 8 * HOUR);
  assert.equal(bob.run.endsAt.getTime() - bob.run.startedAt.getTime(), 4 * HOUR);

  world.setRules({ ...DEFAULT_EXPEDITION_RULES, falaise: { ...DEFAULT_EXPEDITION_RULES.falaise, durationMinutes: 60, fragments: { min: 50, max: 50 } } });
  const stored = await world.store.find(alice.run.runId);
  assert.deepEqual(stored?.draw, alice.run.draw, 'un changement de réglages ne retouche pas une expédition partie');
  assert.equal(stored?.endsAt.getTime(), alice.run.endsAt.getTime());
});

test('retour automatique à l’heure : montagne ajoutée, gains versés, emplacement libéré, annonce en file', async () => {
  const world = expeditionWorld();
  world.collection.seed('alice', 'Mont_Ventoux');
  const { run } = await world.service.launch(GUILD, 'alice', 'sentier');

  world.clock.now = run.endsAt.getTime() - 1;
  assert.equal(await world.service.settleDue(), 0, 'rien ne rentre avant l’heure');

  world.clock.now = run.endsAt.getTime();
  assert.equal(await world.service.settleDue(), 1);
  assert.deepEqual(world.collection.ids('alice'), ['Mont_Ventoux', run.draw.mountainId], 'la collection existante est conservée et enrichie');
  assert.deepEqual(world.rewards.balances.get('alice'), { fragments: run.draw.fragments, boosters: run.draw.booster ? 1 : 0 });

  const settled = await world.store.find(run.runId);
  assert.equal(settled?.status, 'settled');
  assert.equal(settled?.arrivedNew, true);
  assert.equal(settled?.publishStatus, 'pending');
  assert.equal(await world.service.active(GUILD, 'alice'), null);
  assert.equal((await world.service.launch(GUILD, 'alice', 'sommet')).status, 'started', 'un nouveau départ est possible après le retour');
});

test('redémarrage : un retour interrompu à chaque étape reprend sans rien attribuer deux fois', async () => {
  for (const crashAfter of ['fixArrival', 'unlock', 'credit'] as const) {
    const world = expeditionWorld({ random: () => 0.01 });
    const { run } = await world.service.launch(GUILD, 'alice', 'sommet');
    world.clock.now = run.endsAt.getTime();

    const original = { fixArrival: world.store.fixArrival.bind(world.store), unlock: world.collection.unlock.bind(world.collection), credit: world.rewards.credit.bind(world.rewards) };
    const crash = (step: typeof crashAfter) => async (...args: never[]) => {
      await (original[step] as (...a: never[]) => Promise<unknown>)(...args);
      throw new Error(`arrêt après ${step}`);
    };
    if (crashAfter === 'fixArrival') world.store.fixArrival = crash('fixArrival') as typeof world.store.fixArrival;
    if (crashAfter === 'unlock') world.collection.unlock = crash('unlock') as typeof world.collection.unlock;
    if (crashAfter === 'credit') world.rewards.credit = crash('credit') as typeof world.rewards.credit;

    assert.equal(await world.service.settleDue(), 0);
    assert.equal(world.failures.length, 1, `${crashAfter} : l’échec est signalé`);
    assert.notEqual(await world.service.active(GUILD, 'alice'), null, `${crashAfter} : l’emplacement reste pris tant que le retour n’est pas fini`);

    world.store.fixArrival = original.fixArrival;
    world.collection.unlock = original.unlock;
    world.rewards.credit = original.credit;
    assert.equal(await world.service.settleDue(), 1, `${crashAfter} : la reprise termine le retour`);
    assert.equal(await world.service.settleDue(), 0, `${crashAfter} : un passage de plus ne fait rien`);

    assert.deepEqual(world.collection.ids('alice'), [run.draw.mountainId], `${crashAfter} : une seule montagne`);
    assert.deepEqual(world.rewards.balances.get('alice'), { fragments: run.draw.fragments, boosters: 1 }, `${crashAfter} : gains versés une fois`);
    assert.equal((await world.store.find(run.runId))?.arrivedNew, true, `${crashAfter} : la nouveauté reste celle du premier passage`);
  }
});

test('deux passages du cron en même temps : une seule attribution', async () => {
  const world = expeditionWorld();
  const { run } = await world.service.launch(GUILD, 'alice', 'falaise');
  world.clock.now = run.endsAt.getTime() + HOUR;
  const settled = await Promise.all([world.service.settleDue(), world.service.settleDue(), world.service.settleDue()]);
  assert.equal(settled.reduce((sum, count) => sum + count, 0), 1);
  assert.deepEqual(world.collection.ids('alice'), [run.draw.mountainId]);
  assert.equal(world.rewards.receipts.size, 1);
  assert.ok(world.rewards.receipts.has(`alice:${expeditionReceipt(run.runId)}`));
});

test('montagne obtenue entre le départ et le retour : pas de doublon, retour marqué comme déjà possédé', async () => {
  const world = expeditionWorld();
  const { run } = await world.service.launch(GUILD, 'alice', 'sentier');
  world.collection.seed('alice', run.draw.mountainId);
  world.clock.now = run.endsAt.getTime();
  await world.service.settleDue();
  assert.deepEqual(world.collection.ids('alice'), [run.draw.mountainId]);
  assert.equal((await world.store.find(run.runId))?.arrivedNew, false);
});
