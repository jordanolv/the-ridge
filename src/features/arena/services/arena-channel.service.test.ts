import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHETYPES, DEFAULT_CAR } from '../modules/rocket-league/rocket-league.rules';
import { rocketLeague } from '../modules/rocket-league/rocket-league.module';
import { kickoffLaunch, type KickoffLaunch } from '../testing/arena-fakes';
import { arenaChannelHarness, render } from '../testing/arena-channel-fakes';
import { PermissionFlagsBits } from 'discord.js';
import { DISCORD_CATEGORY_LIMIT } from '../arena.ports';
import { lockedForMembers, MEMBERS_CAN, MEMBERS_CANNOT } from './arena-channel.discord';
import { adminChannel, MAX_ARCHIVE_ATTEMPTS } from './arena-channel.service';
import { arenaAnnouncement } from './arena.views';
import { matchButtonId, MATCHES_PER_MESSAGE, stepMessages } from './arena-channel.views';

type Harness = ReturnType<typeof arenaChannelHarness>;

const launchInput = (overrides: Partial<KickoffLaunch> = {}) => kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8, ...overrides });

const DAY = 24 * 3600_000;

async function harnessWith(configure: (harness: Harness) => void = () => {}) {
  const harness = arenaChannelHarness(undefined, undefined, 'channel');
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

const SCORE = /\d+\s*[–-]\s*\d+/;

test('lancement : un salon 🏆・kickoff-<n> dans la catégorie du salon des jeux, un seul panneau, et un renvoi depuis le salon des annonces', async () => {
  const harness = await harnessWith();
  const edition = await harness.lifecycle.launch(launchInput());

  const [[channelId, channel]] = [...harness.gateway.channels.entries()];
  assert.deepEqual(channel, { name: '🏆・kickoff-1', categoryId: 'cat-games' });
  const inChannel = harness.gateway.in(channelId);
  assert.equal(inChannel.length, 1);
  assert.match(inChannel[0].json, /Inscriptions ouvertes/);
  assert.match(inChannel[0].json, /tab=profil/);
  assert.match(inChannel[0].json, /tab=classements/);
  const pointer = harness.gateway.in('announce');
  assert.equal(pointer.length, 1);
  assert.match(pointer[0].json, new RegExp(`<#${channelId}>`));
  assert.deepEqual(adminChannel(await harness.channels.byEdition(edition.id)), { status: 'dedicated', channelId, reason: null });
});

test('la catégorie réglée dans l’admin passe avant celle du salon des jeux', async () => {
  const harness = await harnessWith(h => (h.settings.settings.channel = { ...h.settings.settings.channel, categoryId: 'cat-kickoff' }));
  await harness.lifecycle.launch(launchInput());
  assert.equal([...harness.gateway.channels.values()][0].categoryId, 'cat-kickoff');
});

test('tout le tournoi dans le salon : tirage, un message par passage sans score ni affiche avec ses replays, podium, puis archivage', async () => {
  const harness = await harnessWith(h => (h.settings.settings.channel = { ...h.settings.settings.channel, archiveCategoryId: 'cat-archives' }));
  const edition = await harness.lifecycle.launch(launchInput());
  await register(harness, ['1', '2', '3']);
  await runToEnd(harness);

  const channelId = [...harness.gateway.channels.keys()][0];
  const messages = harness.gateway.in(channelId);
  const finished = (await harness.editions.byId(edition.id))!;
  const steps = finished.rounds.length;
  assert.equal(messages.length, 1 + 1 + steps + 1, 'suivi + tirage + un message par passage + podium');
  assert.equal(harness.gateway.in('announce').length, 1, 'le salon des annonces ne reçoit que le renvoi');

  const [tracker, draw, ...rest] = messages;
  const results = rest.slice(0, steps);
  const podium = rest[steps];
  assert.ok(tracker.edits > 0, 'le suivi est édité en place');
  assert.match(tracker.json, /Terminée/);
  assert.match(tracker.json, /Salon archivé/);
  assert.match(draw.json, /Tirage/);
  assert.match(draw.json, /<@1>/);

  for (const message of results) {
    assert.doesNotMatch(message.json, /\|\|/, 'pas de spoiler : rien à cacher');
    assert.doesNotMatch(message.json, SCORE, 'aucun score');
    assert.doesNotMatch(message.json, /<@|🤖/, 'aucune affiche : elle trahirait les tours d’avant');
    assert.match(message.json, new RegExp(`edition=${edition.id}&match=`));
  }
  assert.match(results[0].json, /Swiss · tour 1/);
  assert.match(podium.json, /Champion/);
  assert.match(podium.json, /match=(gf|gf-reset)/);
  assert.equal(harness.gateway.channels.get(channelId)!.categoryId, 'cat-archives');
  assert.equal(harness.gateway.channels.get(channelId)!.locked, true);
  assert.deepEqual(adminChannel(await harness.channels.byEdition(edition.id)), { status: 'archived', channelId, reason: null });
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
  assert.deepEqual(adminChannel(await harness.channels.byEdition(edition.id)), { status: 'fallback', channelId: null, reason: 'il manque au bot la permission Gérer les salons' });

  await register(harness, ['1']);
  await runToEnd(harness);
  const announce = harness.gateway.in('announce');
  assert.match(announce[0].json, /Inscriptions ouvertes|Terminée/);
  assert.ok(announce.some(message => /Tirage/.test(message.json)));
  assert.ok(announce.some(message => /Palmarès/.test(message.json)));
  assert.ok(announce.every(message => !/Tout le tournoi se suit dans/.test(message.json)));
  const withBanner = announce.filter(message => /attachment:\/\/arene-/.test(message.json));
  assert.equal(withBanner.length, 1, 'seul le palmarès porte la bannière');
  assert.match(withBanner[0].json, /Palmarès/);
  assert.equal(withBanner[0].json.match(/attachment:\/\//g)?.length, 1);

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
  assert.ok(announce.some(message => /## ⚔️ Swiss · tour 1/.test(message.json) && /Replay/.test(message.json)));
  assert.deepEqual(adminChannel(await harness.channels.byEdition(edition.id)), { status: 'lost', channelId, reason: null });
  assert.deepEqual(harness.errors, []);
});

test('suppression du salon N jours après la fin (30 par défaut), jamais avec « Jamais »', async () => {
  const harness = await harnessWith();
  const edition = await harness.lifecycle.launch(launchInput());
  await harness.lifecycle.cancel();
  const channelId = [...harness.gateway.channels.keys()][0];
  assert.match(harness.gateway.in(channelId).at(-1)!.json, /annulée/);
  const archivedAt = (await harness.channels.byEdition(edition.id))!.archivedAt!;
  assert.equal(harness.settings.settings.channel.deleteAfterDays, 30);

  harness.settings.settings.channel = { ...harness.settings.settings.channel, deleteAfterDays: 0 };
  harness.setNow(new Date(archivedAt.getTime() + 60 * DAY));
  await harness.channelService.sync();
  assert.deepEqual(harness.gateway.deleted, [], '« Jamais »');

  harness.settings.settings.channel = { ...harness.settings.settings.channel, deleteAfterDays: 3 };
  harness.setNow(new Date(archivedAt.getTime() + 3 * DAY - 1000));
  await harness.channelService.sync();
  assert.deepEqual(harness.gateway.deleted, []);
  harness.setNow(new Date(archivedAt.getTime() + 3 * DAY));
  await harness.channelService.sync();
  assert.deepEqual(harness.gateway.deleted, [channelId]);
  assert.deepEqual(adminChannel(await harness.channels.byEdition(edition.id)), { status: 'deleted', channelId, reason: null });
  assert.deepEqual(await harness.channels.maintained(), []);
});

test('salon archivé d’une édition introuvable : supprimé au délai par défaut', async () => {
  const harness = await harnessWith(h => (h.settings.settings.channel = { ...h.settings.settings.channel, deleteAfterDays: 0 }));
  const edition = await harness.lifecycle.launch(launchInput());
  await harness.lifecycle.cancel();
  const channelId = [...harness.gateway.channels.keys()][0];
  const archivedAt = (await harness.channels.byEdition(edition.id))!.archivedAt!;
  harness.editions.editions.splice(0, harness.editions.editions.length);

  harness.setNow(new Date(archivedAt.getTime() + 30 * DAY - 1000));
  await harness.channelService.sync();
  assert.deepEqual(harness.gateway.deleted, []);
  harness.setNow(new Date(archivedAt.getTime() + 30 * DAY));
  await harness.channelService.sync();
  assert.deepEqual(harness.gateway.deleted, [channelId]);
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
  assert.equal(announce[0].json, JSON.stringify([arenaAnnouncement('open', { ...edition }, rocketLeague)].map(container => container.toJSON())));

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
  const messages = stepMessages(played, rocketLeague, 0);
  assert.equal(messages.length, Math.ceil(8 / MATCHES_PER_MESSAGE));
  const count = (node: unknown): number => {
    if (!node || typeof node !== 'object') return 0;
    const value = node as { type?: number; components?: unknown[]; accessory?: unknown };
    return (value.type ? 1 : 0) + (value.components ?? []).reduce<number>((sum, child) => sum + count(child), 0) + count(value.accessory);
  };
  for (const message of messages) assert.ok(count({ components: JSON.parse(render(message)) }) <= 40);
  assert.ok(matchButtonId({ id: 'a'.repeat(24) }, { id: 'g7r13m15' }, rocketLeague).length <= 100);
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

test('enregistrement du salon impossible : aucun salon n’est créé sans sa trace en base', async () => {
  const harness = await harnessWith();
  harness.channels.create = async () => {
    throw new Error('MongoDB injoignable');
  };
  await harness.lifecycle.launch(launchInput());
  assert.equal(harness.gateway.channels.size, 0);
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

test('catégorie d’archive inaccessible : verrouillé, puis archivé sur place après quelques essais, avec avertissement', async () => {
  const harness = await harnessWith(h => (h.settings.settings.channel = { ...h.settings.settings.channel, archiveCategoryId: 'cat-archives' }));
  const edition = await harness.lifecycle.launch(launchInput());
  const channelId = [...harness.gateway.channels.keys()][0];
  harness.gateway.failOn('move', 100, channelId);
  await harness.lifecycle.cancel();
  assert.equal(harness.gateway.channels.get(channelId)!.locked, true);
  assert.equal((await harness.channels.byEdition(edition.id))!.archivedAt, null);

  for (let i = 0; i < MAX_ARCHIVE_ATTEMPTS + 2; i++) await harness.channelService.sync();
  const record = (await harness.channels.byEdition(edition.id))!;
  assert.ok(record.archivedAt, 'archivé sur place');
  assert.equal(record.archiveAttempts, MAX_ARCHIVE_ATTEMPTS);
  assert.equal(harness.gateway.channels.get(channelId)!.categoryId, 'cat-games');
  assert.ok(harness.warnings.some(warning => /archivé sur place/.test(warning)));
  assert.match(harness.gateway.in(channelId)[0].json, /Salon archivé/);
});

test('catégorie pleine : les plus vieux salons archivés font place, sinon repli signalé dans l’admin', async () => {
  const harness = await harnessWith(h => (h.settings.settings.channel = { ...h.settings.settings.channel, deleteAfterDays: 0 }));
  const zero = { champion: 0, finalist: 0, semifinalist: 0 };
  const first = await harness.lifecycle.launch(launchInput({ rewards: zero }));
  await harness.lifecycle.cancel();
  const firstChannel = (await harness.channels.byEdition(first.id))!.channelId!;
  harness.gateway.foreignInCategory.set('cat-games', DISCORD_CATEGORY_LIMIT - 1);

  const second = await harness.lifecycle.launch(launchInput({ rewards: zero }));
  assert.deepEqual(harness.gateway.deleted, [firstChannel]);
  assert.equal(adminChannel(await harness.channels.byEdition(second.id))!.status, 'dedicated');
  await harness.lifecycle.cancel();

  harness.gateway.foreignInCategory.set('cat-games', DISCORD_CATEGORY_LIMIT);
  const third = await harness.lifecycle.launch(launchInput({ rewards: zero }));
  const status = adminChannel(await harness.channels.byEdition(third.id))!;
  assert.equal(status.status, 'fallback');
  assert.match(status.reason!, /pleine/);
});

test('redémarrage pendant la création du salon : le salon déjà créé est repris, pas laissé orphelin', async () => {
  const harness = await harnessWith();
  const edition = await harness.lifecycle.launch(launchInput());
  const channelId = (await harness.channels.byEdition(edition.id))!.channelId!;
  harness.channels.records.set(edition.id, { ...harness.channels.records.get(edition.id)!, mode: 'creating', channelId: null, tracker: null, posted: [] });
  const before = harness.gateway.channels.size;

  await harness.channelService.sync();
  assert.equal(harness.gateway.channels.size, before);
  assert.deepEqual(adminChannel(await harness.channels.byEdition(edition.id)), { status: 'dedicated', channelId, reason: null });
});

test('le salon se verrouille vraiment : ni messages, ni fils, ni réactions, ni commandes, ni apps externes', () => {
  for (const flag of [
    PermissionFlagsBits.SendMessages,
    PermissionFlagsBits.SendMessagesInThreads,
    PermissionFlagsBits.CreatePublicThreads,
    PermissionFlagsBits.CreatePrivateThreads,
    PermissionFlagsBits.AddReactions,
    PermissionFlagsBits.UseApplicationCommands,
    PermissionFlagsBits.UseExternalApps,
  ]) {
    assert.ok(MEMBERS_CANNOT.includes(flag));
  }
  assert.deepEqual(MEMBERS_CAN, [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory]);
  const lock = lockedForMembers();
  assert.equal(lock.ViewChannel, true);
  assert.equal(lock.UseApplicationCommands, false);
  assert.equal(lock.UseExternalApps, false);
  assert.equal(lock.SendMessages, false);
});
