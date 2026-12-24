import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ArenaAnnouncement } from '../arena.ports';
import { rocketLeague } from '../modules/rocket-league/rocket-league.module';
import { ARCHETYPES, DEFAULT_CAR } from '../modules/rocket-league/rocket-league.rules';
import { arenaHarness, disciplineHarness, kickoffLaunch } from '../testing/arena-fakes';
import { duelDiscipline } from '../testing/duel.module';
import { arenaAnnouncement } from './arena.views';

test('chaque annonce se construit, mène à l’Activity et ne donne aucun score avant la remise des prix', async () => {
  const harness = arenaHarness();
  await harness.lifecycle.launch(kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8 }));
  await harness.player.saveProfile({ id: '1', displayName: 'Un' }, { stats: ARCHETYPES[0].stats, car: DEFAULT_CAR });
  await harness.player.register({ id: '1', displayName: 'Un' }, 'join');

  const render = async (kind: ArenaAnnouncement) => JSON.stringify(arenaAnnouncement(kind, (await harness.editions.latest())!, rocketLeague).toJSON());
  const open = await render('open');
  assert.match(open, /activity:open:rocket-league\?section=kickoff/);
  assert.match(open, /Rocket League · Édition #1/);
  assert.match(open, /\*\*8\*\* pilotes, complétés par des bots\. Phase suisse en BO3/);
  await harness.lifecycle.forceNext();
  await harness.lifecycle.forceNext();
  const round = await render('round');
  assert.match(round, /Swiss · tour 1/);
  assert.doesNotMatch(round, /\d+\s*[–-]\s*\d+/);
  for (let i = 0; i < 10; i++) await harness.lifecycle.forceNext();
  assert.match(await render('awards'), /Champion/);
  assert.doesNotMatch(await render('cancelled'), /activity:open/);
});

test('les annonces reprennent le nom, la couleur et les textes du module', async () => {
  const harness = disciplineHarness({ discipline: duelDiscipline });
  const edition = await harness.lifecycle.launch({ ...harness.settings.settings.defaults, startsAt: '2026-12-26T19:00:00.000Z', size: 6 });
  const container = arenaAnnouncement('open', edition, duelDiscipline).toJSON();
  const json = JSON.stringify(container);
  assert.equal(container.accent_color, duelDiscipline.accentColor);
  assert.match(json, /🎯 Duel · Édition #1/);
  assert.match(json, /\*\*6\*\* lanceurs/);
  assert.match(json, /Créer mon lanceur/);
  assert.match(json, /activity:open:duel/);
});
