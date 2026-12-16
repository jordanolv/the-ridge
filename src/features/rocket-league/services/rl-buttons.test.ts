import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AttachmentBuilder, ButtonInteraction, ChannelType, EmbedBuilder, MessageFlags } from 'discord.js';
import { rlHarness } from '../testing/rl-fakes';
import { FakeChannel, THREAD_PERMISSIONS, fakeChannel } from '../testing/rl-channel-fakes';
import { slotKey } from './schedule.rules';
import { shopButtonId } from './rl-shop.views';
import { rlButtonHandler } from './rl-buttons';
import { RL_TOURNAMENT_BUTTON_PREFIX } from '../rocket-league.constants';

const NOW = 1_797_400_000;

const payloads = new Map<string, unknown>();

function interactionIn(channel: FakeChannel, customId: string) {
  const record = (name: string) => async (payload?: unknown) => { channel.events.push(name); payloads.set(name, payload); };
  return {
    customId,
    user: { id: 'alice' },
    channel,
    reply: record('reply'),
    update: record('update'),
    deferUpdate: record('deferUpdate'),
    followUp: record('followUp'),
    editReply: record('editReply'),
  } as unknown as ButtonInteraction;
}

const archivedPost = () => fakeChannel({ id: 'post', type: ChannelType.PublicThread, archived: true, permissions: THREAD_PERMISSIONS });

async function click(channel: FakeChannel, customId: string, h: ReturnType<typeof rlHarness>) {
  const handler = rlButtonHandler(customId);
  assert.ok(handler);
  await handler(interactionIn(channel, customId), h.services);
}

test('s inscrire depuis un post archivé le rouvre avant de mettre l annonce à jour', async () => {
  const h = rlHarness({ nowS: NOW });
  await h.tournaments.upsertObserved([{ key: slotKey(NOW + 3600, 'Soccar', 2), startTime: NOW + 3600, title: '2v2 Soccar', mode: 'Soccar', teamSize: 2, secondChanceTime: null }]);
  const post = archivedPost();
  await click(post, `${RL_TOURNAMENT_BUTTON_PREFIX}:join:${h.tournaments.docs[0].id}`, h);
  assert.deepEqual(post.events, ['setArchived:false', 'update']);
  assert.deepEqual(h.tournaments.docs[0].participants, ['alice']);
});

test('changer de boutique depuis un post archivé le rouvre avant de remplacer l image', async () => {
  const h = rlHarness({ nowS: NOW });
  const snapshot = await h.snapshots.save({
    day: '2026-12-16', takenAt: NOW, endsAt: null,
    sections: [{ title: 'Boutique du jour', lines: [] }, { title: 'Vitrine', lines: [] }],
  });
  const post = archivedPost();
  await click(post, shopButtonId(snapshot.id, 1), h);
  assert.deepEqual(post.events, ['deferUpdate', 'setArchived:false', 'editReply']);
  assert.deepEqual(h.renderer.renders, [{ snapshotId: snapshot.id, sectionIndex: 1 }]);
});

test('un ancien message de boutique (texte et image en pièce jointe) devient l embed au premier clic', async () => {
  const h = rlHarness({ nowS: NOW });
  const snapshot = await h.snapshots.save({
    day: '2026-12-16', takenAt: NOW, endsAt: NOW + 3600,
    sections: [{ title: 'Boutique du jour', lines: [] }, { title: 'Vitrine', lines: [] }],
  });
  const channel = fakeChannel({ id: 'shop', type: ChannelType.GuildText });
  await click(channel, shopButtonId(snapshot.id, 1), h);

  const payload = payloads.get('editReply') as { content: unknown; attachments: unknown[]; embeds: EmbedBuilder[]; files: AttachmentBuilder[] };
  assert.equal(payload.content, null);
  assert.deepEqual(payload.attachments, []);
  assert.equal(payload.embeds[0].data.title, 'Vitrine (2026-12-16)');
  assert.equal(payload.embeds[0].data.image?.url, 'attachment://boutique-rl-2-1.png');
  assert.deepEqual(payload.files.map((file) => file.name), ['boutique-rl-2-1.png', 'the-ridge.png']);
});

test('un bouton d une boutique purgée répond en éphémère sans toucher au message', async () => {
  const h = rlHarness({ nowS: NOW });
  const channel = fakeChannel({ id: 'shop', type: ChannelType.GuildText });
  await click(channel, shopButtonId('f'.repeat(24), 0), h);
  assert.deepEqual(channel.events, ['deferUpdate', 'followUp']);
  assert.equal((payloads.get('followUp') as { flags: number }).flags, MessageFlags.Ephemeral);
});

test('un identifiant de boutique illisible est ignoré', async () => {
  const h = rlHarness({ nowS: NOW });
  const channel = fakeChannel({ id: 'shop', type: ChannelType.GuildText });
  await click(channel, 'rl:shop:ancien-format', h);
  assert.deepEqual(channel.events, []);
  assert.deepEqual(h.renderer.renders, []);
});
