import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ButtonInteraction, ChannelType } from 'discord.js';
import { rlHarness } from '../testing/rl-fakes';
import { FakeChannel, THREAD_PERMISSIONS, fakeChannel } from '../testing/rl-channel-fakes';
import { slotKey } from './schedule.rules';
import { shopButtonId } from './rl-shop.views';
import { rlButtonHandler } from './rl-buttons';
import { RL_TOURNAMENT_BUTTON_PREFIX } from '../rocket-league.constants';

const NOW = 1_797_400_000;

function interactionIn(channel: FakeChannel, customId: string) {
  const record = (name: string) => async () => { channel.events.push(name); };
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
