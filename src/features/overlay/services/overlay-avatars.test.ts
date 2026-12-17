import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OverlayAvatars } from './overlay-avatars';
import { cachedFor, cachedPerKey } from './cached-for';

const URL_A = 'https://cdn.discordapp.com/avatars/100000000000000001/abc.png?size=64';
const URL_B = 'https://cdn.discordapp.com/avatars/100000000000000002/def.png?size=64';

test('la clé d\'avatar est opaque, stable, et ne contient pas l\'identifiant Discord', () => {
  const avatars = new OverlayAvatars(async () => null);
  const key = avatars.keyFor(URL_A)!;
  assert.match(key, /^[A-Za-z0-9_-]{22}$/);
  assert.equal(avatars.keyFor(URL_A), key);
  assert.notEqual(avatars.keyFor(URL_B), key);
  assert.ok(!key.includes('100000000000000001'));
  assert.equal(avatars.keyFor(null), null);
});

test('seules les clés émises se téléchargent, une fois, puis depuis le cache borné', async () => {
  const downloads: string[] = [];
  const avatars = new OverlayAvatars(async url => {
    downloads.push(url);
    return Buffer.from(url);
  }, { keys: 2, images: 1 });

  assert.equal(await avatars.image('../../etc/passwd'), null);
  assert.equal(await avatars.image('A'.repeat(22)), null);

  const a = avatars.keyFor(URL_A)!;
  const [first, second] = await Promise.all([avatars.image(a), avatars.image(a)]);
  assert.equal(first?.toString(), URL_A);
  assert.equal(second, first);
  assert.deepEqual(downloads, [URL_A]);

  const b = avatars.keyFor(URL_B)!;
  await avatars.image(b);
  await avatars.image(a);
  assert.deepEqual(downloads, [URL_A, URL_B, URL_A]);

  avatars.keyFor('https://cdn.discordapp.com/avatars/3/c.png');
  avatars.keyFor('https://cdn.discordapp.com/avatars/4/d.png');
  assert.equal(await avatars.image(b), null);
  assert.equal((await avatars.image(a))?.toString(), URL_A);
});

test('un téléchargement en échec ne reste pas en cache', async () => {
  let fail = true;
  const avatars = new OverlayAvatars(async () => {
    if (fail) throw new Error('réseau');
    return Buffer.from('png');
  });
  const key = avatars.keyFor(URL_A)!;
  assert.equal(await avatars.image(key), null);
  fail = false;
  assert.equal((await avatars.image(key))?.toString(), 'png');
});

test('cachedFor garde le résultat pendant sa durée et oublie un échec', async () => {
  let now = 0;
  let calls = 0;
  let fail = false;
  const load = cachedFor(30, async () => {
    calls++;
    if (fail) throw new Error('db');
    return calls;
  }, () => now);

  assert.equal(await load(), 1);
  now = 29;
  assert.equal(await load(), 1);
  now = 30;
  fail = true;
  await assert.rejects(load());
  fail = false;
  assert.equal(await load(), 3);
});

test('cachedPerKey garde un résultat par clé, sans mélanger les membres, et plafonne le nombre de clés', async () => {
  let now = 0;
  const loads: string[] = [];
  const load = cachedPerKey(30, 2, async (key) => {
    loads.push(key);
    return `profil-${key}`;
  }, () => now);

  assert.equal(await load('a'), 'profil-a');
  assert.equal(await load('b'), 'profil-b');
  assert.equal(await load('a'), 'profil-a');
  assert.deepEqual(loads, ['a', 'b']);
  await load('c');
  await load('a');
  assert.deepEqual(loads, ['a', 'b', 'c', 'a']);
  now = 30;
  await load('c');
  assert.equal(loads.at(-1), 'c');
});
