import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChannelType, RESTJSONErrorCodes } from 'discord.js';
import { RlChannelDirectory, DEFAULT_FORUM_POST_TITLE, FORUM_POST_OPENING, channelChoiceProblem } from './rl-channels';
import { RlChannelFacts, RlPermission, postingProblem } from './rl-channel.rules';
import {
  FakeChannel,
  TEXT_PERMISSIONS,
  THREAD_PERMISSIONS,
  fakeChannel,
  fakeForum,
  fakeGuild,
} from '../testing/rl-channel-fakes';

function facts(kind: RlChannelFacts['kind'], permissions: RlPermission[], locked = false): RlChannelFacts {
  return { kind, name: 'rocket', locked, granted: (permission) => permissions.includes(permission) };
}

function directory(channels: FakeChannel[], reopenFailures: string[] = []) {
  return new RlChannelDirectory(() => fakeGuild(channels), (name) => { reopenFailures.push(name); });
}

const thread = (options: Partial<Parameters<typeof fakeChannel>[0]> = {}) =>
  fakeChannel({ id: 'post', name: '🚀 Rocket League', type: ChannelType.PublicThread, parentId: 'forum', permissions: THREAD_PERMISSIONS, ...options });

test('un salon texte avec « Envoyer des messages » reste valable, comme avant', () => {
  assert.equal(postingProblem(facts('text', ['ViewChannel', 'SendMessages']), 'reminders'), null);
});

test('un post exige « Envoyer des messages dans les fils », pas « Envoyer des messages »', () => {
  assert.equal(postingProblem(facts('thread', ['ViewChannel', 'SendMessagesInThreads']), 'reminders'), null);
  const problem = postingProblem(facts('thread', ['ViewChannel', 'SendMessages']), 'reminders');
  assert.match(problem ?? '', /Envoyer des messages dans les fils/);
});

test('un post verrouillé exige « Gérer les fils »', () => {
  const problem = postingProblem(facts('thread', ['ViewChannel', 'SendMessagesInThreads'], true), 'reminders');
  assert.match(problem ?? '', /Gérer les fils/);
  assert.match(problem ?? '', /verrouillé/);
  assert.equal(postingProblem(facts('thread', ['ViewChannel', 'SendMessagesInThreads', 'ManageThreads'], true), 'reminders'), null);
});

test('la boutique exige « Joindre des fichiers » et « Intégrer des liens » pour son embed et son image', () => {
  assert.equal(postingProblem(facts('text', ['ViewChannel', 'SendMessages']), 'reminders'), null);
  assert.match(postingProblem(facts('text', ['ViewChannel', 'SendMessages']), 'shop') ?? '', /Joindre des fichiers.*Intégrer des liens/);
  assert.match(postingProblem(facts('text', ['ViewChannel', 'SendMessages', 'AttachFiles']), 'shop') ?? '', /la permission « Intégrer des liens »/);
  assert.equal(postingProblem(facts('text', ['ViewChannel', 'SendMessages', 'AttachFiles', 'EmbedLinks']), 'shop'), null);
});

test('un forum est refusé avec une erreur explicite qui renvoie vers ses posts', () => {
  const problem = postingProblem(facts('forum', TEXT_PERMISSIONS), 'reminders');
  assert.match(problem ?? '', /est un forum/);
  assert.match(problem ?? '', /post/);
});

test('un post archivé est désarchivé avant d être rendu pour l envoi', async () => {
  const post = thread({ archived: true });
  const channel = await directory([post]).openForPosting('post', 'reminders');
  await channel.send({ content: 'hello' });
  assert.deepEqual(post.events, ['setArchived:false', 'send']);
});

test('l échec du désarchivage est ignoré et signalé, l envoi est tenté quand même', async () => {
  const post = thread({ archived: true, unarchiveFails: true });
  const failures: string[] = [];
  const channel = await directory([post], failures).openForPosting('post', 'shop');
  assert.equal(channel.id, 'post');
  assert.deepEqual(failures, ['🚀 Rocket League']);
});

test('un post actif n est pas touché, un salon texte non plus', async () => {
  const post = thread();
  const text = fakeChannel({ id: 'text', type: ChannelType.GuildText, permissions: TEXT_PERMISSIONS });
  await directory([post, text]).openForPosting('post', 'reminders');
  await directory([post, text]).openForPosting('text', 'shop');
  assert.deepEqual(post.events, []);
  assert.deepEqual(text.events, []);
});

test('envoyer vers un forum configuré échoue avec l erreur explicite, sans rien poster', async () => {
  const forum = fakeForum({ id: 'forum' });
  await assert.rejects(directory([forum]).openForPosting('forum', 'shop'), /est un forum/);
  assert.deepEqual(forum.created, []);
});

test('une permission manquante dans le post fait échouer l envoi avec son nom', async () => {
  const post = thread({ permissions: ['ViewChannel', 'SendMessages', 'AttachFiles'] });
  await assert.rejects(directory([post]).openForPosting('post', 'reminders'), /Envoyer des messages dans les fils/);
  const locked = thread({ locked: true, archived: true });
  await assert.rejects(directory([locked]).openForPosting('post', 'reminders'), /Gérer les fils/);
  assert.deepEqual(locked.events, []);
});

test('la validation refuse un fil inconnu, d un autre serveur ou sans droit d écriture', async () => {
  const foreign = thread({ id: 'foreign', guildId: 'other-guild' });
  const mute = thread({ id: 'mute', permissions: ['ViewChannel'] });
  const ok = thread({ id: 'ok' });
  const dir = directory([foreign, mute, ok]);
  assert.match(await dir.problemWith('missing', 'reminders') ?? '', /introuvable/);
  assert.match(await dir.problemWith('foreign', 'reminders') ?? '', /introuvable/);
  assert.match(await dir.problemWith('mute', 'reminders') ?? '', /Envoyer des messages dans les fils/);
  assert.equal(await dir.problemWith('ok', 'reminders'), null);
});

test('le rapport d un post donne son forum et son état d archivage', async () => {
  const report = await directory([thread({ archived: true })]).inspect('post', 'shop');
  assert.deepEqual(report, { id: 'post', name: '🚀 Rocket League', kind: 'thread', parentId: 'forum', archived: true, problem: null });
});

test('les posts d un forum réunissent actifs et archivés récents, sans doublon', async () => {
  const active = thread({ id: 'a', name: 'Actif' });
  const archived = thread({ id: 'b', name: 'Archivé', archived: true });
  const forum = fakeForum({ id: 'forum', active: [active], archived: [archived, active] });
  const posts = await directory([forum]).listForumPosts('forum');
  assert.deepEqual(posts, [
    { id: 'a', name: 'Actif', archived: false },
    { id: 'b', name: 'Archivé', archived: true },
  ]);
  const text = fakeChannel({ id: 'text', type: ChannelType.GuildText });
  await assert.rejects(directory([text]).listForumPosts('text'), /Forum text introuvable/);
});

test('créer un post : titre par défaut, message d ouverture, étiquette si le forum l exige', async () => {
  const forum = fakeForum({ id: 'forum', requireTag: true, tags: [{ id: 'tag1', name: 'Jeux' }] });
  const post = await directory([forum]).createForumPost('forum', '   ');
  assert.equal(post.name, DEFAULT_FORUM_POST_TITLE);
  assert.equal(forum.created[0].message.content, FORUM_POST_OPENING);
  assert.deepEqual(forum.created[0].appliedTags, ['tag1']);

  const free = fakeForum({ id: 'free' });
  await directory([free]).createForumPost('free', 'Tournois RL');
  assert.equal(free.created[0].name, 'Tournois RL');
  assert.equal(free.created[0].appliedTags, undefined);
});

test('à l enregistrement, seul un salon changé est validé : l ancien salon texte ne bloque rien', async () => {
  const forum = fakeForum({ id: 'forum' });
  const mute = fakeChannel({ id: 'legacy', type: ChannelType.GuildText, permissions: ['ViewChannel'] });
  const dir = directory([forum, mute, thread()]);
  const current = { channelId: 'legacy', shopChannelId: null };

  assert.equal(await channelChoiceProblem(dir, { channelId: 'legacy', shopChannelId: null }, current), null);
  assert.equal(await channelChoiceProblem(dir, { channelId: 'legacy', shopChannelId: 'post' }, current), null);
  assert.match(await channelChoiceProblem(dir, { channelId: 'forum', shopChannelId: null }, current) ?? '', /^Salon des annonces : .*est un forum/);
  assert.match(await channelChoiceProblem(dir, { channelId: 'legacy', shopChannelId: 'missing' }, current) ?? '', /^Salon de la boutique : .*introuvable/);
});

const text = (options: Partial<Parameters<typeof fakeChannel>[0]> = {}) =>
  fakeChannel({ id: 'salon', type: ChannelType.GuildText, permissions: TEXT_PERMISSIONS, messageIds: ['annonce'], ...options });

test('le retrait supprime le message dans le salon où il a été publié', async () => {
  const channel = text();
  assert.equal(await directory([channel]).deleteMessage('salon', 'annonce'), 'deleted');
  assert.deepEqual(channel.events, ['delete:annonce']);
});

test('le retrait rouvre le post archivé avant de supprimer le message', async () => {
  const post = thread({ archived: true, messageIds: ['annonce'] });
  assert.equal(await directory([post]).deleteMessage('post', 'annonce'), 'deleted');
  assert.deepEqual(post.events, ['setArchived:false', 'delete:annonce']);
});

test('un message ou un salon disparu compte comme déjà retiré', async () => {
  assert.equal(await directory([text()]).deleteMessage('salon', 'supprime-a-la-main'), 'missing');
  assert.equal(await directory([]).deleteMessage('salon', 'annonce'), 'missing');
});

test('un refus de Discord est rendu tel quel, sans exception', async () => {
  for (const refusal of [RESTJSONErrorCodes.MissingPermissions, RESTJSONErrorCodes.MissingAccess]) {
    assert.equal(await directory([text({ deleteRefusal: refusal })]).deleteMessage('salon', 'annonce'), 'forbidden');
  }
  const locked = thread({ archived: true, unarchiveFails: true, messageIds: ['annonce'] });
  assert.equal(await directory([locked]).deleteMessage('post', 'annonce'), 'forbidden');
  assert.deepEqual(locked.events, ['setArchived:false']);
});

test('une panne réseau ou un serveur indisponible remonte pour être retentée', async () => {
  const outage = new Error('connect ETIMEDOUT');
  await assert.rejects(new RlChannelDirectory(() => fakeGuild([text()], { fetchError: outage })).deleteMessage('salon', 'annonce'), outage);
  await assert.rejects(new RlChannelDirectory(() => undefined).deleteMessage('salon', 'annonce'), /Serveur Discord indisponible/);
});

test('un post réarchivé entre la réouverture et la suppression remonte pour être retenté', async () => {
  const post = thread({ archived: true, messageIds: ['annonce'] });
  post.setArchived = async (archived) => { post.events.push(`setArchived:${archived}`); return post; };
  await assert.rejects(directory([post]).deleteMessage('post', 'annonce'), /InvalidActionOnArchivedThread/);
});

test('un désarchivage en panne remonte au lieu de finir en refus définitif', async () => {
  const outage = new Error('503 Service Unavailable');
  const post = thread({ archived: true, unarchiveError: outage, messageIds: ['annonce'] });
  await assert.rejects(directory([post]).deleteMessage('post', 'annonce'), outage);
  assert.deepEqual(post.events, ['setArchived:false']);
});
