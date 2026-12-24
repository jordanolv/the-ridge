import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHETYPES, DEFAULT_CAR, DEFAULT_FORMAT, DEFAULT_REWARDS } from '../kickoff.rules';
import type { KickoffLaunchInput } from '../kickoff.types';
import { kickoffChannelHarness, render } from '../testing/kickoff-channel-fakes';
import { adminChannel } from './kickoff-channel.service';
import { kickoffAnnouncement } from './kickoff.views';
import { matchButtonId, MATCHES_PER_MESSAGE, stepMessages } from './kickoff-channel.views';

type Harness = ReturnType<typeof kickoffChannelHarness>;

const launchInput = (overrides: Partial<KickoffLaunchInput> = {}): KickoffLaunchInput => ({
  startsAt: '2026-12-26T19:00:00.000Z',
  ...DEFAULT_FORMAT,
  bracketSize: 8,
  rewards: DEFAULT_REWARDS,
  ...overrides,
});

const DAY = 24 * 3600_000;

async function harnessWith(configure: (harness: Harness) => void = () => {}) {
  const harness = kickoffChannelHarness();
  harness.settings.settings.announceChannelId = 'announce';
  configure(harness);
  return harness;
}

async function register(harness: Harness, ids: string[]) {
  for (const id of ids) {
    await harness.player.saveProfile({ id, displayName: `Membre ${id}` }, { stats: ARCHETYPES[0].stats, car: DEFAULT_CAR });
    await harness.player.register({ id, displayName: `Membre ${id}` }, 'join');
  }
}

async function runToEnd(harness: Harness) {
  for (let i = 0; i < 14 && (await harness.editions.latest())?.status !== 'finished'; i++) await harness.lifecycle.forceNext();
}

const visibleText = (json: string) => json.replace(/\|\|[^|]*\|\|/g, '');
const SCORE = /\d+\s*[–-]\s*\d+/;

test('lancement : un salon 🏆・kickoff-<n> dans la catégorie du salon des jeux, suivi puis annonce, et un renvoi depuis le salon des annonces', async () => {
  const harness = await harnessWith();
  const edition = await harness.lifecycle.launch(launchInput());

  const [[channelId, channel]] = [...harness.gateway.channels.entries()];
  assert.deepEqual(channel, { name: '🏆・kickoff-1', categoryId: 'cat-games' });
  const inChannel = harness.gateway.in(channelId);
  assert.equal(inChannel.length, 2);
  assert.match(inChannel[0].json, /Inscriptions ouvertes/);
  assert.match(inChannel[0].json, /tab=pilote/);
  assert.match(inChannel[1].json, /Les inscriptions sont ouvertes/);
  const pointer = harness.gateway.in('announce');
  assert.equal(pointer.length, 1);
  assert.match(pointer[0].json, new RegExp(`<#${channelId}>`));
  assert.deepEqual(adminChannel(await harness.channels.byEdition(edition.id)), { status: 'dedicated', channelId });
});

test('la catégorie réglée dans l’admin passe avant celle du salon des jeux', async () => {
  const harness = await harnessWith(h => (h.settings.settings.channel = { ...h.settings.settings.channel, categoryId: 'cat-kickoff' }));
  await harness.lifecycle.launch(launchInput());
  assert.equal([...harness.gateway.channels.values()][0].categoryId, 'cat-kickoff');
});

test('tout le tournoi dans le salon : tirage, un message par passage avec scores sous spoiler et replays, podium, puis archivage', async () => {
  const harness = await harnessWith(h => (h.settings.settings.channel = { ...h.settings.settings.channel, archiveCategoryId: 'cat-archives' }));
  const edition = await harness.lifecycle.launch(launchInput());
  await register(harness, ['1', '2', '3']);
  await runToEnd(harness);

  const channelId = [...harness.gateway.channels.keys()][0];
  const messages = harness.gateway.in(channelId);
  const finished = (await harness.editions.byId(edition.id))!;
  const steps = finished.rounds.length;
  assert.equal(messages.length, 2 + 1 + steps + 1, 'suivi + annonce + tirage + un message par passage + podium');
  assert.equal(harness.gateway.in('announce').length, 1, 'le salon des annonces ne reçoit que le renvoi');

  const [tracker, , draw, ...rest] = messages;
  const results = rest.slice(0, steps);
  const podium = rest[steps];
  assert.ok(tracker.edits > 0, 'le suivi est édité en place');
  assert.match(tracker.json, /Terminée/);
  assert.match(tracker.json, /Salon archivé/);
  assert.match(draw.json, /Tirage/);
  assert.match(draw.json, /<@1>/);

  for (const message of results) {
    assert.match(message.json, /\|\|/);
    assert.doesNotMatch(visibleText(message.json), SCORE, 'aucun score hors spoiler');
    assert.match(message.json, new RegExp(`edition=${edition.id}&match=`));
  }
  assert.match(results[0].json, /Swiss · tour 1/);
  assert.match(podium.json, /Champion/);
  assert.match(podium.json, /match=(gf|gf-reset)/);
  assert.equal(harness.gateway.channels.get(channelId)!.archivedIn, 'cat-archives');
  assert.deepEqual(adminChannel(await harness.channels.byEdition(edition.id)), { status: 'archived', channelId });
  assert.deepEqual(harness.errors, []);
});

test('une annonce rejouée pour le même passage n’est publiée qu’une fois', async () => {
  const harness = await harnessWith();
  await harness.lifecycle.launch(launchInput());
  await register(harness, ['1']);
  await harness.lifecycle.forceNext();
  await harness.lifecycle.forceNext();
  const channelId = [...harness.gateway.channels.keys()][0];
  const before = harness.gateway.in(channelId).length;
  const edition = (await harness.editions.latest())!;
  await harness.channelService.announce('round', edition, await harness.settings.get());
  await harness.channelService.announce('draw', edition, await harness.settings.get());
  assert.equal(harness.gateway.in(channelId).length, before);
});

test('le suivi reprend les inscriptions au passage du cron, sans édition inutile', async () => {
  const harness = await harnessWith();
  await harness.lifecycle.launch(launchInput());
  const channelId = [...harness.gateway.channels.keys()][0];
  const tracker = harness.gateway.in(channelId)[0];
  await register(harness, ['1', '2']);
  await harness.channelService.sync();
  assert.match(tracker.json, /2 \/ 8/);
  assert.match(tracker.json, /<@2>/);
  const edits = tracker.edits;
  await harness.channelService.sync();
  assert.equal(tracker.edits, edits);
});

test('sans la permission de créer le salon : repli sur le salon des annonces, jamais archivé ni supprimé', async () => {
  const harness = await harnessWith(h => {
    h.gateway.denyCreation = true;
    h.settings.settings.channel = { ...h.settings.settings.channel, deleteAfterDays: 1 };
  });
  const edition = await harness.lifecycle.launch(launchInput());
  assert.equal(harness.gateway.channels.size, 0);
  assert.equal(harness.warnings.length, 1);
  assert.match(harness.warnings[0], /Gérer les salons/);
  assert.deepEqual(adminChannel(await harness.channels.byEdition(edition.id)), { status: 'fallback', channelId: null });

  await register(harness, ['1']);
  await runToEnd(harness);
  const announce = harness.gateway.in('announce');
  assert.match(announce[0].json, /Inscriptions ouvertes|Terminée/);
  assert.ok(announce.some(message => /Tirage/.test(message.json)));
  assert.ok(announce.some(message => /Palmarès/.test(message.json)));
  assert.ok(announce.every(message => !/Tout le tournoi se suit dans/.test(message.json)));

  harness.setNow(new Date(Date.now() + 40 * DAY));
  await harness.channelService.sync();
  assert.deepEqual(harness.gateway.deleted, []);
  assert.ok(harness.gateway.existing.has('announce'));
});

test('salon supprimé à la main en plein tournoi : la suite part dans le salon des annonces, un seul avertissement', async () => {
  const harness = await harnessWith();
  const edition = await harness.lifecycle.launch(launchInput());
  await register(harness, ['1']);
  const channelId = [...harness.gateway.channels.keys()][0];
  harness.gateway.removeByHand(channelId);

  await harness.lifecycle.forceNext();
  await harness.lifecycle.forceNext();
  await harness.channelService.sync();

  assert.equal(harness.warnings.filter(warning => /supprimé/.test(warning)).length, 1);
  const announce = harness.gateway.in('announce');
  assert.equal(announce.filter(message => /Programme/.test(message.json)).length, 1, 'le suivi est reposté une fois dans le salon des annonces');
  assert.ok(announce.some(message => /Tirage/.test(message.json)));
  assert.ok(announce.some(message => /Swiss · tour 1/.test(message.json) && /\|\|/.test(message.json)));
  assert.deepEqual(adminChannel(await harness.channels.byEdition(edition.id)), { status: 'lost', channelId });
  assert.deepEqual(harness.errors, []);
});

test('suppression du salon N jours après la fin, jamais avec « Jamais »', async () => {
  const harness = await harnessWith();
  const edition = await harness.lifecycle.launch(launchInput());
  await harness.lifecycle.cancel();
  const channelId = [...harness.gateway.channels.keys()][0];
  assert.match(harness.gateway.in(channelId).at(-1)!.json, /annulée/);
  const archivedAt = (await harness.channels.byEdition(edition.id))!.archivedAt!;

  harness.setNow(new Date(archivedAt.getTime() + 30 * DAY));
  await harness.channelService.sync();
  assert.deepEqual(harness.gateway.deleted, [], 'réglage par défaut : jamais');

  harness.settings.settings.channel = { ...harness.settings.settings.channel, deleteAfterDays: 3 };
  harness.setNow(new Date(archivedAt.getTime() + 3 * DAY - 1000));
  await harness.channelService.sync();
  assert.deepEqual(harness.gateway.deleted, []);
  harness.setNow(new Date(archivedAt.getTime() + 3 * DAY));
  await harness.channelService.sync();
  assert.deepEqual(harness.gateway.deleted, [channelId]);
  assert.deepEqual(adminChannel(await harness.channels.byEdition(edition.id)), { status: 'deleted', channelId });
  assert.deepEqual(await harness.channels.maintained(), []);
});

test('salon d’archive supprimé à la main : oublié sans repli ni avertissement', async () => {
  const harness = await harnessWith(h => (h.settings.settings.channel = { ...h.settings.settings.channel, deleteAfterDays: 1 }));
  await harness.lifecycle.launch(launchInput());
  await harness.lifecycle.cancel();
  const channelId = [...harness.gateway.channels.keys()][0];
  harness.gateway.removeByHand(channelId);
  harness.setNow(new Date(Date.now() + 2 * DAY));
  await harness.channelService.sync();
  assert.deepEqual(await harness.channels.maintained(), []);
  assert.equal(harness.gateway.in('announce').length, 1, 'rien de plus que le renvoi du lancement');
});

test('édition sans salon (lancée avant, ou option coupée) : les annonces d’avant, dans le salon des annonces', async () => {
  const harness = await harnessWith(h => (h.settings.settings.channel = { ...h.settings.settings.channel, enabled: false }));
  const edition = await harness.lifecycle.launch(launchInput());
  await register(harness, ['1']);
  await harness.lifecycle.forceNext();
  assert.equal(harness.gateway.channels.size, 0);
  assert.equal(await harness.channels.byEdition(edition.id), null);
  const announce = harness.gateway.in('announce');
  assert.equal(announce.length, 2);
  assert.equal(announce[0].json, JSON.stringify([kickoffAnnouncement('open', { ...edition })].map(container => container.toJSON())));

  harness.settings.settings.channel = { ...harness.settings.settings.channel, enabled: true };
  await harness.lifecycle.forceNext();
  await harness.channelService.sync();
  assert.equal(harness.gateway.channels.size, 0, 'une édition en cours ne se voit pas créer de salon en route');
  assert.equal(harness.gateway.in('announce').length, 3);
});

test('les messages de passage restent dans les limites Discord, ids de boutons compris', async () => {
  const harness = await harnessWith();
  const edition = await harness.lifecycle.launch(launchInput({ bracketSize: 16 }));
  await register(harness, ['1']);
  await harness.lifecycle.forceNext();
  await harness.lifecycle.forceNext();
  const played = (await harness.editions.byId(edition.id))!;
  const messages = stepMessages(played, 0);
  assert.equal(messages.length, Math.ceil(8 / MATCHES_PER_MESSAGE));
  const count = (node: unknown): number => {
    if (!node || typeof node !== 'object') return 0;
    const value = node as { type?: number; components?: unknown[]; accessory?: unknown };
    return (value.type ? 1 : 0) + (value.components ?? []).reduce<number>((sum, child) => sum + count(child), 0) + count(value.accessory);
  };
  for (const message of messages) assert.ok(count({ components: JSON.parse(render(message)) }) <= 40);
  assert.ok(matchButtonId({ id: 'a'.repeat(24) }, { id: 'gf-reset' }).length <= 100);
});

test('un suivi impossible à éditer ne bloque pas les résultats du passage', async () => {
  const harness = await harnessWith();
  await harness.lifecycle.launch(launchInput());
  await register(harness, ['1']);
  await harness.lifecycle.forceNext();
  const channelId = [...harness.gateway.channels.keys()][0];
  harness.gateway.failOn('edit', 5);
  await harness.lifecycle.forceNext();
  assert.ok(harness.gateway.in(channelId).some(message => /## ⚔️ Swiss · tour 1/.test(message.json)));
});

test('une annonce refusée par Discord est rendue puis republiée au passage suivant du cron', async () => {
  const harness = await harnessWith();
  const edition = await harness.lifecycle.launch(launchInput());
  await register(harness, ['1']);
  await harness.lifecycle.forceNext();
  const channelId = [...harness.gateway.channels.keys()][0];
  harness.gateway.failOn('post', 1, channelId);
  await harness.lifecycle.forceNext();
  assert.equal(harness.errors.length, 1);
  assert.ok(!harness.gateway.in(channelId).some(message => /## ⚔️ Swiss · tour 1/.test(message.json)));
  assert.ok(!(await harness.channels.byEdition(edition.id))!.posted.includes('step:0'));

  await harness.channelService.sync();
  assert.equal(harness.gateway.in(channelId).filter(message => /## ⚔️ Swiss · tour 1/.test(message.json)).length, 1);
  await harness.channelService.sync();
  assert.equal(harness.gateway.in(channelId).filter(message => /## ⚔️ Swiss · tour 1/.test(message.json)).length, 1);
});

test('enregistrement du salon impossible : le salon créé est supprimé, pas laissé orphelin', async () => {
  const harness = await harnessWith();
  harness.channels.create = async () => {
    throw new Error('MongoDB injoignable');
  };
  await harness.lifecycle.launch(launchInput());
  assert.equal(harness.gateway.channels.size, 1);
  assert.deepEqual(harness.gateway.deleted, [[...harness.gateway.channels.keys()][0]]);
  assert.equal(harness.errors.length, 1);
});

test('une édition en échec n’empêche pas la maintenance des autres, et n’avertit qu’une fois', async () => {
  const harness = await harnessWith(h => (h.settings.settings.channel = { ...h.settings.settings.channel, deleteAfterDays: 1 }));
  const first = await harness.lifecycle.launch(launchInput({ rewards: { champion: 0, finalist: 0, semifinalist: 0 } }));
  await harness.lifecycle.cancel();
  const firstChannel = (await harness.channels.byEdition(first.id))!.channelId!;
  await harness.lifecycle.launch(launchInput({ rewards: { champion: 0, finalist: 0, semifinalist: 0 } }));
  const secondChannel = [...harness.gateway.channels.keys()].find(id => id !== firstChannel)!;
  await register(harness, ['1']);
  harness.channels.records.forEach(record => record.editionId === first.id || record.posted.splice(0));
  harness.gateway.failOn('post', 10, secondChannel);
  harness.gateway.failOn('edit', 10, secondChannel);

  harness.setNow(new Date(Date.now() + 2 * DAY));
  await harness.channelService.sync();
  await harness.channelService.sync();
  assert.deepEqual(harness.gateway.deleted, [firstChannel]);
  assert.equal(harness.warnings.filter(warning => /non mis à jour/.test(warning)).length, 1);
});
