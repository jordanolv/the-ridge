import { test } from 'node:test';
import assert from 'node:assert/strict';
import { characterEmoji, syncAscensionEmojis } from './ascension-emojis';

function store() {
  const cache = new Map<string, { name: string; animated: boolean; managed: boolean }>();
  const created: string[] = [];
  const create = async ({ name }: { name: string }) => {
    created.push(name);
    cache.set(name, { name, animated: false, managed: false });
  };
  return { cache, created, create };
}

test('synchro idempotente, personnages actifs uniquement, recréation après suppression', async () => {
  const emojis = store();
  const sync = () => syncAscensionEmojis(emojis, async message => assert.fail(message));
  await sync();
  assert.deepEqual(emojis.created.sort(), ['asc_astronaute', 'asc_aube', 'asc_iron_man']);
  emojis.created.length = 0;
  await sync();
  assert.deepEqual(emojis.created, []);
  emojis.cache.delete('asc_iron_man');
  emojis.cache.delete('asc_astronaute');
  await sync();
  assert.deepEqual(emojis.created, ['asc_iron_man', 'asc_astronaute']);
});

test('permission refusée : un seul avertissement, sans bloquer le panneau', async () => {
  const warnings: string[] = [];
  await syncAscensionEmojis({ ...store(), create: async () => { throw new Error('Missing Permissions'); } }, async message => warnings.push(message));
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Missing Permissions/);
});

test('arrêt à 50 émojis statiques', async () => {
  const emojis = store();
  for (let i = 0; i < 49; i++) await emojis.create({ name: String(i) });
  await syncAscensionEmojis(emojis, async () => undefined);
  assert.equal(emojis.cache.size, 50);
});

test('le rendu suit l’identifiant Discord courant après recréation', () => {
  const emojis = store();
  const skin = { name: 'asc_iron_man', managed: false, animated: false };
  emojis.cache.set('123', skin);
  assert.equal(characterEmoji(emojis, 'iron-man'), '<:asc_iron_man:123>');
  emojis.cache.delete('123');
  assert.equal(characterEmoji(emojis, 'iron-man'), undefined);
  emojis.cache.set('456', skin);
  assert.equal(characterEmoji(emojis, 'iron-man'), '<:asc_iron_man:456>');
});
