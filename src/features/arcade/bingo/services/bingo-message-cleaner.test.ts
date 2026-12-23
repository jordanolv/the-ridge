import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DiscordAPIError, RESTJSONErrorCodes } from 'discord.js';
import { BingoMessageCleaner } from './bingo-message-cleaner';

const apiError = (code: number) =>
  new DiscordAPIError({ code, message: 'refus' }, code, 403, 'DELETE', 'https://discord.com/api/v10/channels/jeux/messages/1', { body: undefined });

function message(outcome: 'ok' | number) {
  let calls = 0;
  return {
    channelId: 'jeux',
    get calls() {
      return calls;
    },
    async delete() {
      calls++;
      if (outcome !== 'ok') throw apiError(outcome);
    },
  };
}

test('message de jeu supprimé', async () => {
  const cleaner = new BingoMessageCleaner(() => assert.fail('pas d’avertissement'));
  const entry = message('ok');
  assert.equal(await cleaner.remove(entry), true);
  assert.equal(entry.calls, 1);
});

test('déjà supprimé par quelqu’un d’autre : rien à signaler', async () => {
  const cleaner = new BingoMessageCleaner(() => assert.fail('pas d’avertissement'), () => assert.fail('pas d’erreur'));
  assert.equal(await cleaner.remove(message(RESTJSONErrorCodes.UnknownMessage)), true);
});

test('sans « Gérer les messages » : un seul avertissement, plus aucune tentative jusqu’à la partie suivante', async () => {
  const warnings: string[] = [];
  const cleaner = new BingoMessageCleaner((channelId) => warnings.push(channelId));

  const first = message(RESTJSONErrorCodes.MissingPermissions);
  assert.equal(await cleaner.remove(first), false);
  const next = message(RESTJSONErrorCodes.MissingPermissions);
  for (let i = 0; i < 5; i++) assert.equal(await cleaner.remove(next), false);

  assert.equal(next.calls, 0, 'pas d’appel Discord en boucle');
  assert.equal(cleaner.deletes, false);
  assert.deepEqual(warnings, ['jeux']);

  cleaner.newGame();
  assert.equal(await cleaner.remove(message(RESTJSONErrorCodes.MissingAccess)), false);
  assert.deepEqual(warnings, ['jeux'], 'toujours pas la permission : pas de second avertissement');

  cleaner.newGame();
  assert.equal(await cleaner.remove(message('ok')), true);
  cleaner.newGame();
  await cleaner.remove(message(RESTJSONErrorCodes.MissingPermissions));
  assert.deepEqual(warnings, ['jeux', 'jeux'], 'permission rendue puis retirée : nouvel avertissement');
});

test('autre erreur Discord : signalée, la suppression reste active', async () => {
  const errors: unknown[] = [];
  const cleaner = new BingoMessageCleaner(() => assert.fail('pas d’avertissement'), (error) => errors.push(error));
  assert.equal(await cleaner.remove(message(RESTJSONErrorCodes.UnknownChannel)), false);
  assert.equal(errors.length, 1);
  assert.equal(cleaner.deletes, true);
});
