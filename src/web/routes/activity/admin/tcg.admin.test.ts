import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { fakeActivityClient, GUILD, realFetch, stubDiscordIdentity } from '../../../../features/activity/testing/activity-fakes';
import { fakeTcgAdminServices } from '../../../../features/tcg/testing/tcg-fakes';
import { mountActivityAdmin } from '../admin.endpoints';
import { fakeActivityAdminServices } from './testing/admin-services-fakes';

stubDiscordIdentity();

const savedGuild = process.env.GUILD_ID;
before(() => {
  process.env.GUILD_ID = GUILD;
});
after(() => {
  if (savedGuild === undefined) delete process.env.GUILD_ID;
  else process.env.GUILD_ID = savedGuild;
});

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const JPEG = Buffer.from('ffd8ffe000104a464946000101', 'hex');

const TCG_ROUTES: [string, string][] = [
  ['GET', '/tcg'],
  ['POST', '/tcg/sets'],
  ['PUT', '/tcg/sets/x'],
  ['GET', '/tcg/sets/x/cards'],
  ['POST', '/tcg/sets/x/cards'],
  ['PUT', '/tcg/cards/x'],
  ['DELETE', '/tcg/cards/x'],
  ['POST', '/tcg/assets'],
  ['PUT', '/tcg/overlays'],
  ['GET', '/tcg/transition'],
  ['POST', '/tcg/transition'],
];

async function server() {
  const tcg = fakeTcgAdminServices();
  const app = express();
  app.use(express.json());
  const router = express.Router();
  mountActivityAdmin(router, { client: fakeActivityClient, services: { ...fakeActivityAdminServices(), tcg: tcg.deps } });
  app.use(router);
  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  const base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}/api/activity/admin`;
  const call = async (method: string, path: string, token?: string, body?: Buffer | object) => {
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    let payload: Buffer | string | undefined;
    if (Buffer.isBuffer(body)) {
      headers['Content-Type'] = 'image/png';
      payload = body;
    } else if (body) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const response = await realFetch(`${base}${path}`, { method, headers, body: payload });
    return { status: response.status, cache: response.headers.get('cache-control'), body: (await response.json().catch(() => null)) as Record<string, any> };
  };
  return { call, tcg, close: () => listening.close() };
}

test('atelier TCG : chaque route admin répond 401 sans session et 403 à un non-admin, sans rien écrire', async () => {
  const { call, tcg, close } = await server();
  try {
    for (const [method, path] of TCG_ROUTES) {
      const body = path === '/tcg/assets' ? PNG : { confirm: true, code: 'TRG', name: 'The Ridge' };
      for (const token of [undefined, 'jeton-bidon']) {
        const response = await call(method, path, token, method === 'GET' ? undefined : body);
        assert.equal(response.status, 401, `${method} ${path}`);
        assert.equal(response.cache, 'no-store');
      }
      for (const token of ['jeton-bob', 'jeton-intrus', 'jeton-etranger']) {
        const response = await call(method, path, token, method === 'GET' ? undefined : body);
        assert.equal(response.status, 403, `${method} ${path} (${token})`);
        assert.deepEqual(Object.keys(response.body), ['error']);
      }
    }
    assert.equal(tcg.world.catalog.sets.length, 0);
    assert.equal((await tcg.world.catalog.config(GUILD)).enabled, false);
  } finally {
    close();
  }
});

test('atelier TCG : un admin crée une série, téléverse une illustration et crée une carte', async () => {
  const { call, close } = await server();
  try {
    const set = await call('POST', '/tcg/sets', 'jeton-ada', { code: 'trg', name: 'The Ridge', accentColor: '#f5c451', status: 'active' });
    assert.equal(set.status, 200);
    assert.equal(set.body.code, 'TRG');
    assert.equal((await call('POST', '/tcg/sets', 'jeton-ada', { code: 'TRG', name: 'Doublon' })).status, 409);

    const upload = await call('POST', '/tcg/assets', 'jeton-ada', PNG);
    assert.equal(upload.status, 200);
    assert.equal(upload.body.contentType, 'image/png');

    const svg = await call('POST', '/tcg/assets', 'jeton-ada', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'));
    assert.equal(svg.status, 415);

    const card = await call('POST', `/tcg/sets/${set.body.id}/cards`, 'jeton-ada', {
      number: 1,
      title: 'Le Camp',
      categoryLabel: 'ref',
      rarity: 'legendary',
      imageAssetId: upload.body.id,
    });
    assert.equal(card.status, 200);
    assert.equal(card.body.categoryLabel, 'REF');
    assert.equal(card.body.imageUrl, `/api/tcg/assets/${upload.body.id}`);
    assert.equal(card.body.fullArt, true);
    assert.equal(card.body.imageFocusY, 20);

    assert.equal((await call('POST', '/tcg/assets?kind=overlay', 'jeton-ada', JPEG)).status, 415);
    const overlay = await call('POST', '/tcg/assets?kind=overlay', 'jeton-ada', PNG);
    assert.equal(overlay.status, 200);
    const jpeg = await call('POST', '/tcg/assets', 'jeton-ada', JPEG);
    assert.equal((await call('PUT', '/tcg/overlays', 'jeton-ada', { scope: 'global', rarity: 'epic', mode: 'fullArt', assetId: jpeg.body.id })).status, 400);
    const slots = await call('PUT', '/tcg/overlays', 'jeton-ada', { scope: set.body.id, rarity: 'legendary', mode: 'fullArt', assetId: overlay.body.id, hideText: true });
    assert.equal(slots.status, 200);
    assert.deepEqual(slots.body.sets[0].overlays, [{ rarity: 'legendary', mode: 'fullArt', assetId: overlay.body.id, hideText: true }]);

    const transition = await call('POST', '/tcg/transition', 'jeton-ada', {});
    assert.equal(transition.status, 400);
  } finally {
    close();
  }
});
