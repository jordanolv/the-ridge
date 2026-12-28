import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChannelType, ComponentType, ContainerBuilder, PermissionFlagsBits, type Client } from 'discord.js';
import { bannerFile, withBanner } from '../../../shared/discord/banners';
import { ArenaChannelPermissionError } from '../arena.ports';
import { arenaMessagePayload, discordArenaChannels } from './arena-channel.discord';

function fakeClient() {
  const created: { name: string; parent?: string; permissionOverwrites: { id: unknown; allow?: bigint[]; deny?: bigint[] }[] }[] = [];
  const everyone = { id: 'everyone' };
  const me = { id: 'bot', permissions: { has: () => true } };
  const guild = {
    roles: { everyone },
    members: { fetchMe: async () => me },
    channels: {
      fetch: async () => null,
      create: async (options: (typeof created)[number]) => {
        created.push(options);
        return { id: 'nouveau' };
      },
    },
  };
  const client = { guilds: { fetch: async () => guild } } as unknown as Client;
  return { client, created, everyone, me };
}

test('création : @everyone lit sans écrire ni lancer de commande, le bot écrit', async () => {
  const { client, created, everyone, me } = fakeClient();
  const gateway = discordArenaChannels(client, { guildId: 'guild', gamesChannelId: async () => null });
  assert.equal(await gateway.createChannel('🏆・kickoff-1', null), 'nouveau');
  const [options] = created;
  const members = options.permissionOverwrites.find(overwrite => overwrite.id === everyone)!;
  assert.ok(members.allow!.includes(PermissionFlagsBits.ViewChannel));
  for (const flag of [PermissionFlagsBits.SendMessages, PermissionFlagsBits.UseApplicationCommands, PermissionFlagsBits.UseExternalApps, PermissionFlagsBits.CreatePublicThreads]) {
    assert.ok(members.deny!.includes(flag));
  }
  const bot = options.permissionOverwrites.find(overwrite => overwrite.id === me)!.allow!;
  assert.ok(bot.includes(PermissionFlagsBits.SendMessages));
  assert.ok(bot.includes(PermissionFlagsBits.AttachFiles), 'la bannière du palmarès est une pièce jointe');
  assert.equal((options as unknown as { type: ChannelType }).type, ChannelType.GuildText);
});

function guildWith(channels: Record<string, unknown>, canManage = true) {
  const created: Record<string, unknown>[] = [];
  const everyone = { id: 'everyone' };
  const me = { id: 'bot', permissions: { has: () => canManage } };
  const guild = {
    roles: { everyone },
    members: { fetchMe: async () => me },
    channels: {
      fetch: async (id?: string) => (id === undefined ? new Map(Object.entries(channels)) : (channels[id] ?? null)),
      create: async (options: Record<string, unknown>) => {
        created.push(options);
        return { id: `nouveau-${created.length}` };
      },
    },
  };
  const client = { user: { id: 'bot' }, guilds: { fetch: async () => guild } } as unknown as Client;
  return { gateway: discordArenaChannels(client, { guildId: 'guild', gamesChannelId: async () => null }), created, everyone, me };
}

test('discussion : @everyone peut écrire et réagir, le bot aussi', async () => {
  const category = { id: 'cat', type: ChannelType.GuildCategory, position: 4, permissionsFor: () => ({ has: () => true }) };
  const { gateway, created, everyone } = guildWith({ cat: category });
  await gateway.createChannel('💬・discussion', 'cat', 'discussion');
  const [options] = created as { parent?: string; permissionOverwrites: { id: unknown; allow?: bigint[]; deny?: bigint[] }[] }[];
  assert.equal(options.parent, 'cat');
  const members = options.permissionOverwrites.find(overwrite => overwrite.id === everyone)!;
  for (const flag of [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AddReactions]) assert.ok(members.allow!.includes(flag));
  assert.equal(members.deny, undefined);
});

test('salon demandé dans une catégorie disparue : erreur, jamais créé à la racine', async () => {
  const { gateway, created } = guildWith({});
  await assert.rejects(gateway.createChannel('📢・infos', 'disparue', 'readonly'), /catégorie introuvable/);
  assert.equal(created.length, 0);
});

test('catégorie : placée sous l’ancre, refusée sans Gérer les salons', async () => {
  const anchor = { id: 'ancre', type: ChannelType.GuildCategory, position: 4 };
  const { gateway, created } = guildWith({ ancre: anchor });
  await gateway.createCategory('🏆 Rocket League #2', 'ancre');
  assert.deepEqual({ ...created[0], reason: undefined }, { name: '🏆 Rocket League #2', type: ChannelType.GuildCategory, position: 5, reason: undefined });

  const denied = guildWith({ ancre: anchor }, false);
  await assert.rejects(denied.gateway.createCategory('🏆 Rocket League #2', 'ancre'), ArenaChannelPermissionError);
  assert.equal(denied.created.length, 0);
});

test('reprise d’une carte : seul un message du bot portant ce bouton est retenu', async () => {
  const createdAt = new Date('2026-12-27T21:00:00Z');
  const message = (id: string, author: string, customId: string) => ({ id, author: { id: author }, createdAt, components: [{ toJSON: () => ({ type: 17, components: [{ type: 1, components: [{ type: 2, custom_id: customId }] }] }) }] });
  const recent = new Map([
    ['m1', message('m1', 'membre', 'arena:reveal:e:U1.1')],
    ['m2', message('m2', 'bot', 'arena:reveal:e:U1.10')],
    ['m3', message('m3', 'bot', 'arena:reveal:e:U1.1')],
  ]);
  const info = { id: 'info', type: ChannelType.GuildText, messages: { fetch: async () => recent } };
  const { gateway } = guildWith({ info });
  assert.deepEqual(await gateway.findMessageWithButton('info', 'arena:reveal:e:U1.1'), { messageId: 'm3', postedAt: createdAt });
  assert.equal(await gateway.findMessageWithButton('info', 'arena:reveal:e:U2.1'), null);
});

test('palmarès : la bannière part en pièce jointe à l’envoi comme à l’édition, ou est retirée sans « Joindre des fichiers »', () => {
  const banner = bannerFile('arene');
  const message = [withBanner(new ContainerBuilder(), 'arene', banner).addTextDisplayComponents(text => text.setContent('## 🏆 Palmarès'))];

  const allowed = arenaMessagePayload(message, true);
  assert.deepEqual(allowed.files?.map(file => file.name), [banner.name]);
  assert.equal(allowed.components, message);

  const refused = arenaMessagePayload(message, false);
  assert.equal(refused.files, undefined);
  assert.deepEqual(refused.components[0].toJSON().components.map(component => component.type), [ComponentType.TextDisplay]);

  const plain = [new ContainerBuilder().addTextDisplayComponents(text => text.setContent('Programme'))];
  assert.deepEqual(arenaMessagePayload(plain, true), { components: plain });
});
