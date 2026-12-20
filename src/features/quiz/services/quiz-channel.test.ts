import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeQuizChannel, type QuizChannelSource } from './quiz-channel';

function source(channels: string[], routed: { current: string | null }): QuizChannelSource<string> {
  return {
    fetch: async id => (channels.includes(id) ? id : null),
    route: async () => routed.current,
  };
}

test('le salon unique change entre la publication et la révélation : le quiz actif reste dans son salon de publication', async () => {
  const routed = { current: 'hub-a' as string | null };
  const channels = source(['hub-a', 'hub-b', 'forum-quiz'], routed);
  const publishedIn = await channels.route();

  routed.current = 'hub-b';
  assert.equal(await activeQuizChannel(publishedIn, channels), 'hub-a');
  routed.current = 'forum-quiz';
  assert.equal(await activeQuizChannel(publishedIn, channels), 'hub-a');
  assert.equal(await channels.route(), 'forum-quiz');
});

test('salon de publication supprimé : aucun salon, jamais le nouveau routage', async () => {
  const channels = source(['hub-b'], { current: 'hub-b' });
  assert.equal(await activeQuizChannel('hub-a', channels), null);
});

test('quiz publié avant que son salon soit mémorisé : repli sur le routage', async () => {
  const channels = source(['forum-quiz'], { current: 'forum-quiz' });
  assert.equal(await activeQuizChannel(undefined, channels), 'forum-quiz');
  assert.equal(await activeQuizChannel(null, channels), 'forum-quiz');
});
