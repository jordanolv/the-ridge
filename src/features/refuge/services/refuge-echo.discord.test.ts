import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AttachmentBuilder, DiscordAPIError, EmbedBuilder, PermissionFlagsBits, RESTJSONErrorCodes, type Client, type MessageCreateOptions } from 'discord.js';
import { discordEchoPublisher, requiredEchoPermissions } from './refuge-echo.discord';

const apiError = (code: number) => new DiscordAPIError({ code, message: 'refusé' }, code, 403, 'POST', 'https://discord.com/api/v10/channels/1/messages', { body: {} });

interface FakeChannelOptions {
  thread?: boolean;
  archived?: boolean;
  granted?: bigint[];
  sendError?: Error;
  dm?: boolean;
  sendable?: boolean;
}

function fakeChannel(options: FakeChannelOptions = {}) {
  const log: string[] = [];
  const granted = new Set(options.granted ?? [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.SendMessagesInThreads, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.EmbedLinks]);
  const channel = {
    archived: options.archived ?? false,
    locked: false,
    isDMBased: () => options.dm ?? false,
    isSendable: () => options.sendable ?? true,
    isThread: () => options.thread ?? false,
    guild: { members: { me: { id: 'bot' }, fetchMe: async () => ({ id: 'bot' }) } },
    permissionsFor: () => ({ has: (permission: bigint) => granted.has(permission) }),
    setArchived: async (archived: boolean) => {
      log.push(`archived:${archived}`);
    },
    send: async (message: MessageCreateOptions) => {
      if (options.sendError) throw options.sendError;
      log.push(`send:${message.content}`);
      return { id: 'm1' };
    },
  };
  return { channel, log };
}

function clientWith(fetch: () => Promise<unknown>): () => Client {
  return () => ({ channels: { fetch } }) as unknown as Client;
}

const withFile: MessageCreateOptions = { content: 'écho', files: [new AttachmentBuilder(Buffer.from('png'), { name: 'carte.png' })] };

test('permissions requises : voir, écrire (ou écrire dans les fils), joindre si fichier, intégrer si embed', () => {
  assert.deepEqual(requiredEchoPermissions({}, false), ['ViewChannel', 'SendMessages']);
  assert.deepEqual(requiredEchoPermissions({ files: withFile.files, embeds: [new EmbedBuilder()] }, true), ['ViewChannel', 'SendMessagesInThreads', 'AttachFiles', 'EmbedLinks']);
});

test('salon accessible : le message est envoyé', async () => {
  const { channel, log } = fakeChannel();
  const delivery = await discordEchoPublisher(clientWith(async () => channel)).publish('1', () => withFile);
  assert.deepEqual(delivery, { ok: true });
  assert.deepEqual(log, ['send:écho']);
});

test('salon supprimé : introuvable, sans lever', async () => {
  const missing = discordEchoPublisher(clientWith(async () => {
    throw apiError(RESTJSONErrorCodes.UnknownChannel);
  }));
  assert.deepEqual(await missing.publish('1', () => withFile), { ok: false, reason: 'missing' });
  assert.deepEqual(await discordEchoPublisher(clientWith(async () => null)).publish('1', () => withFile), { ok: false, reason: 'missing' });
});

test('salon caché au bot : refusé', async () => {
  const hidden = discordEchoPublisher(clientWith(async () => {
    throw apiError(RESTJSONErrorCodes.MissingAccess);
  }));
  assert.deepEqual(await hidden.publish('1', () => withFile), { ok: false, reason: 'forbidden' });
});

test('salon vocal ou forum : non pris en charge', async () => {
  const { channel } = fakeChannel({ sendable: false });
  assert.deepEqual(await discordEchoPublisher(clientWith(async () => channel)).publish('1', () => withFile), { ok: false, reason: 'unsupported' });
});

test('permission manquante : refusé avant tout envoi, avec le détail', async () => {
  const { channel, log } = fakeChannel({ granted: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] });
  const delivery = await discordEchoPublisher(clientWith(async () => channel)).publish('1', () => withFile);
  assert.deepEqual(delivery, { ok: false, reason: 'forbidden', detail: 'il me manque *Joindre des fichiers*' });
  assert.deepEqual(log, []);
});

test('fil archivé : rouvert avant l envoi', async () => {
  const { channel, log } = fakeChannel({ thread: true, archived: true });
  assert.deepEqual(await discordEchoPublisher(clientWith(async () => channel)).publish('1', () => withFile), { ok: true });
  assert.deepEqual(log, ['archived:false', 'send:écho']);
});

test('refus Discord à l envoi : refusé ; autre erreur : remontée', async () => {
  const refused = fakeChannel({ sendError: apiError(RESTJSONErrorCodes.MissingPermissions) });
  assert.deepEqual(await discordEchoPublisher(clientWith(async () => refused.channel)).publish('1', () => withFile), { ok: false, reason: 'forbidden' });

  const broken = fakeChannel({ sendError: new Error('Service Unavailable') });
  await assert.rejects(discordEchoPublisher(clientWith(async () => broken.channel)).publish('1', () => withFile), /Service Unavailable/);
});

test('le message est construit selon le salon : fil ou salon textuel et droit de joindre des fichiers', async () => {
  const seen: { inThread: boolean; canAttachFiles?: boolean }[] = [];
  const build = ({ inThread, canAttachFiles }: { inThread: boolean; canAttachFiles?: boolean }) => {
    seen.push({ inThread, canAttachFiles });
    return canAttachFiles ? withFile : { content: 'sans fichier' };
  };
  await discordEchoPublisher(clientWith(async () => fakeChannel({ thread: true }).channel)).publish('1', build);
  await discordEchoPublisher(clientWith(async () => fakeChannel().channel)).publish('1', build);
  const noAttach = fakeChannel({ granted: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks] });
  const delivery = await discordEchoPublisher(clientWith(async () => noAttach.channel)).publish('1', build);
  assert.deepEqual(delivery, { ok: true });
  assert.deepEqual(noAttach.log, ['send:sans fichier']);
  assert.deepEqual(seen, [
    { inThread: true, canAttachFiles: true },
    { inThread: false, canAttachFiles: true },
    { inThread: false, canAttachFiles: false },
  ]);
});
