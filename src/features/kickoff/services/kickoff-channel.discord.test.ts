import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChannelType, PermissionFlagsBits, type Client } from 'discord.js';
import { discordKickoffChannels } from './kickoff-channel.discord';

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
  const gateway = discordKickoffChannels(client, { guildId: 'guild', gamesChannelId: async () => null });
  assert.equal(await gateway.createChannel('🏆・kickoff-1', null), 'nouveau');
  const [options] = created;
  const members = options.permissionOverwrites.find(overwrite => overwrite.id === everyone)!;
  assert.ok(members.allow!.includes(PermissionFlagsBits.ViewChannel));
  for (const flag of [PermissionFlagsBits.SendMessages, PermissionFlagsBits.UseApplicationCommands, PermissionFlagsBits.UseExternalApps, PermissionFlagsBits.CreatePublicThreads]) {
    assert.ok(members.deny!.includes(flag));
  }
  assert.ok(options.permissionOverwrites.find(overwrite => overwrite.id === me)!.allow!.includes(PermissionFlagsBits.SendMessages));
  assert.equal((options as unknown as { type: ChannelType }).type, ChannelType.GuildText);
});
