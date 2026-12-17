import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DiscordAPIError } from 'discord.js';
import { describeError } from './describe-error';

test('une erreur Discord est décrite par son code et son message, jamais par son URL qui porte le jeton', () => {
  const error = new DiscordAPIError(
    { code: 10062, message: 'Unknown interaction' }, 10062, 404, 'POST',
    'https://discord.com/api/v10/interactions/123/jeton-secret/callback', { body: { type: 6 } },
  );
  const description = describeError(error);
  assert.equal(description, 'DiscordAPIError[10062]: Unknown interaction');
  assert.doesNotMatch(description, /jeton-secret/);
});

test('les identifiants d une URI de connexion sont masqués', () => {
  const error = new Error('échec vers mongodb+srv://ridge:motdepasse@cluster0.example.net/the-ridge');
  error.name = 'MongoNetworkError';
  assert.equal(describeError(error), 'MongoNetworkError: échec vers mongodb+srv://***@cluster0.example.net/the-ridge');
});

test('une valeur qui n est pas une erreur reste lisible', () => {
  assert.equal(describeError('panne'), 'panne');
  assert.equal(describeError(undefined), 'undefined');
});
