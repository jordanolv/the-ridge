import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { NotifGameKey } from '../../features/discord/services/games-forum.service';
import { resolveGameChannelWith, resolveHubWith, type GameChannelLookup } from './game-channel';

interface FakeChannel {
  id: string;
  kind: 'text' | 'thread' | 'voice';
}

const HUB = 'hub';
const THREADS: Record<NotifGameKey, string> = { quiz: 'quiz-post', bingo: 'bingo-post', justePrix: 'jp-post', avalanche: 'av-post', enigme: 'enigme-post' };

function lookup(options: { hub?: string | null; channels?: FakeChannel[]; threads?: Partial<Record<NotifGameKey, string | null>> }) {
  const unavailable: string[] = [];
  const channels = options.channels ?? [{ id: HUB, kind: 'text' }, ...Object.values(THREADS).map(id => ({ id, kind: 'thread' as const }))];
  const fake: GameChannelLookup<FakeChannel> = {
    hubChannelId: async () => options.hub ?? null,
    forumThreadId: async game => (options.threads ? options.threads[game] ?? null : THREADS[game]),
    fetch: async id => channels.find(channel => channel.id === id) ?? null,
    isHubChannel: channel => channel.kind === 'text',
    isForumThread: channel => channel.kind === 'thread',
    onHubUnavailable: id => unavailable.push(id),
  };
  return { fake, unavailable };
}

test('salon unique configuré : tous les jeux du midi et le quiz y sont publiés', async () => {
  const { fake } = lookup({ hub: HUB });
  for (const game of ['bingo', 'justePrix', 'avalanche', 'enigme', 'quiz'] as NotifGameKey[]) {
    assert.deepEqual(await resolveGameChannelWith(fake, game), { channel: { id: HUB, kind: 'text' }, mode: 'hub' });
  }
});

test('sans salon unique : chaque jeu garde son post du forum, comme avant', async () => {
  const { fake } = lookup({ hub: null });
  assert.deepEqual(await resolveGameChannelWith(fake, 'justePrix'), { channel: { id: 'jp-post', kind: 'thread' }, mode: 'forum' });
  assert.deepEqual(await resolveGameChannelWith(fake, 'enigme'), { channel: { id: 'enigme-post', kind: 'thread' }, mode: 'forum' });
  assert.equal(await resolveHubWith(fake), null);
});

test('salon unique supprimé ou inutilisable : repli sur le forum et avertissement', async () => {
  const gone = lookup({ hub: 'deleted' });
  assert.equal((await resolveGameChannelWith(gone.fake, 'bingo'))?.mode, 'forum');
  assert.deepEqual(gone.unavailable, ['deleted']);

  const voice = lookup({ hub: HUB, channels: [{ id: HUB, kind: 'voice' }, { id: 'bingo-post', kind: 'thread' }] });
  assert.deepEqual(await resolveGameChannelWith(voice.fake, 'bingo'), { channel: { id: 'bingo-post', kind: 'thread' }, mode: 'forum' });
  assert.deepEqual(voice.unavailable, [HUB]);
});

test('ni salon unique ni post valide : rien, le jeu annule son lancement', async () => {
  assert.equal(await resolveGameChannelWith(lookup({ threads: {} }).fake, 'bingo'), null);
  const notThread = lookup({ channels: [{ id: 'bingo-post', kind: 'text' }] });
  assert.equal(await resolveGameChannelWith(notThread.fake, 'bingo'), null);
});
