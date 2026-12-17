import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PrimeError, PrimeHttpClient, describePrimeError, primeToken } from './prime.client';

const TOKEN = 'prime-secret';

function fakeFetch(status: number, body: unknown, seen: { url?: string; init?: RequestInit } = {}) {
  return async (url: string, init: RequestInit) => {
    seen.url = url;
    seen.init = init;
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  };
}

test('GetSchedule part en QUERY avec le jeton Bearer et la région', async () => {
  const seen: { url?: string; init?: RequestInit } = {};
  const client = new PrimeHttpClient(TOKEN, fakeFetch(200, { Result: { Schedules: [] } }, seen));
  assert.deepEqual(await client.getSchedule('EU'), []);
  assert.equal(seen.url, 'https://prime.rocketplanet.gg/Tournaments/Search/GetSchedule');
  assert.equal(seen.init?.method, 'QUERY');
  assert.equal((seen.init?.headers as Record<string, string>).Authorization, `Bearer ${TOKEN}`);
  assert.deepEqual(JSON.parse(String(seen.init?.body)), { Region: 'EU' });
});

test('un Error Prime, même en HTTP 200, devient une PrimeError typée sans le jeton', async () => {
  const client = new PrimeHttpClient(TOKEN, fakeFetch(200, { Error: { Message: '', Type: 'TimedOut' } }));
  await assert.rejects(client.getSchedule('EU'), (error: unknown) => {
    assert.ok(error instanceof PrimeError);
    assert.equal(error.type, 'TimedOut');
    assert.ok(!describePrimeError(error, TOKEN).includes(TOKEN));
    return true;
  });
});

test('HTTP 403 et réponse illisible sont des pannes', async () => {
  await assert.rejects(new PrimeHttpClient(TOKEN, fakeFetch(403, { Error: { Type: 'AccessExpired' } })).getSchedule('EU'), /AccessExpired/);
  await assert.rejects(new PrimeHttpClient(TOKEN, fakeFetch(200, { Result: {} })).getSchedule('EU'), /InvalidResponse/);
  const unreachable = new PrimeHttpClient(TOKEN, async () => { throw new TypeError('fetch failed'); });
  await assert.rejects(unreachable.getSchedule('EU'), /NetworkError/);
});

test('le jeton est masqué dans toute erreur décrite', () => {
  assert.equal(describePrimeError(new Error(`bad ${TOKEN}`), TOKEN), 'Error : bad [jeton masqué]');
});

test('PRIME_API_TOKEN absent ou vide : pas de jeton', () => {
  assert.equal(primeToken({}), null);
  assert.equal(primeToken({ PRIME_API_TOKEN: '  ' }), null);
  assert.equal(primeToken({ PRIME_API_TOKEN: ' abc ' }), 'abc');
});

test('la vignette d un objet est une image JPEG brute, une erreur JSON donne null', async () => {
  const jpeg = async () => new Response(new Uint8Array([0xff, 0xd8, 0xff]), { status: 200, headers: { 'Content-Type': 'image/jpeg' } });
  assert.deepEqual([...(await new PrimeHttpClient(TOKEN, jpeg).getProductThumbnail(23, 1))!], [0xff, 0xd8, 0xff]);
  const missing = fakeFetch(404, { Error: { Type: 'PreviewUnavailable' } });
  assert.equal(await new PrimeHttpClient(TOKEN, missing).getProductThumbnail(23, null), null);
});

test('ResolveUser renvoie l AccountID, et null pour un pseudo inconnu', async () => {
  const seen: { url?: string; init?: RequestInit } = {};
  const found = new PrimeHttpClient(TOKEN, fakeFetch(200, { Result: { AccountID: 'abc', DisplayName: 'Joueur' } }, seen));
  assert.deepEqual(await found.resolveUser('Joueur'), { AccountID: 'abc', DisplayName: 'Joueur' });
  assert.equal(seen.url, 'https://prime.rocketplanet.gg/Resolver/ResolveUser');
  assert.deepEqual(JSON.parse(String(seen.init?.body)), { User: 'Joueur' });
  const unknown = new PrimeHttpClient(TOKEN, fakeFetch(200, { Error: { Message: '', Type: 'InvalidPlayer' } }));
  assert.equal(await unknown.resolveUser('Personne'), null);
  await assert.rejects(new PrimeHttpClient(TOKEN, fakeFetch(403, { Error: { Type: 'AccessExpired' } })).resolveUser('Joueur'), /AccessExpired/);
});

test('GetPlayersSkills envoie les PlayerIDs en lot', async () => {
  const seen: { url?: string; init?: RequestInit } = {};
  const players = [{ PlayerID: 'Epic|abc|0', Skills: [{ Playlist: 11, Tier: 8, Division: 1, MMR: 30 }] }];
  const client = new PrimeHttpClient(TOKEN, fakeFetch(200, { Result: { Players: players } }, seen));
  assert.deepEqual(await client.getPlayersSkills(['Epic|abc|0']), players);
  assert.deepEqual(JSON.parse(String(seen.init?.body)), { PlayerIDs: ['Epic|abc|0'] });
});

test('une stat arrive en texte et se lit comme un nombre', async () => {
  const seen: { url?: string; init?: RequestInit } = {};
  const client = new PrimeHttpClient(TOKEN, fakeFetch(200, { Result: { LeaderboardID: 'Wins', bHasValue: true, Value: '9537' } }, seen));
  assert.equal(await client.getStatValue('Epic|abc|0', 'Wins'), 9537);
  assert.deepEqual(JSON.parse(String(seen.init?.body)), { PlayerID: 'Epic|abc|0', Stat: 'Wins' });
  assert.equal(await new PrimeHttpClient(TOKEN, fakeFetch(200, { Result: { bHasValue: false } })).getStatValue('Epic|abc|0', 'MVPs'), 0);
  assert.equal(await new PrimeHttpClient(TOKEN, fakeFetch(200, { Result: { bHasValue: true, Value: 'n/a' } })).getStatValue('Epic|abc|0', 'MVPs'), null);
});
