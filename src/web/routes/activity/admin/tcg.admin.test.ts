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
  ['PUT', '/tcg/styles'],
  ['GET', '/tcg/boosters'],
  ['POST', '/tcg/boosters'],
  ['PUT', '/tcg/boosters/x'],
  ['DELETE', '/tcg/boosters/x'],
  ['PUT', '/tcg/config'],
  ['GET', '/tcg/trades'],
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
      const body = path === '/tcg/assets' ? PNG : { confirm: true, code: 'TRG', name: 'The Ridge', scope: 'global', rarity: 'rare', mode: 'classic', css: 'a { color: red }' };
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
    assert.equal(tcg.world.styles.styles.length, 0);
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

test('atelier TCG : un admin enregistre, relit et retire un style CSS, refusé s’il sort de la carte', async () => {
  const { call, close } = await server();
  try {
    const set = await call('POST', '/tcg/sets', 'jeton-ada', { code: 'TRG', name: 'The Ridge' });
    const card = await call('POST', `/tcg/sets/${set.body.id}/cards`, 'jeton-ada', { number: 1, title: 'Le Camp', categoryLabel: 'ref', rarity: 'rare' });
    const css = '/* cadre */\n[data-tcg="cadre"] { background: linear-gradient(90deg, red, blue); }';

    const global = await call('PUT', '/tcg/styles', 'jeton-ada', { scope: 'global', rarity: 'rare', mode: 'classic', css });
    assert.equal(global.status, 200);
    assert.deepEqual(
      global.body.styles.map(({ updatedAt: _at, ...style }: Record<string, unknown>) => style),
      [{ scope: 'global', ownerId: null, rarity: 'rare', mode: 'classic', css }],
    );
    assert.equal((await call('PUT', '/tcg/styles', 'jeton-ada', { scope: 'set', ownerId: set.body.id, rarity: 'rare', mode: 'fullArt', css: 'a { color: red }' })).status, 200);
    const own = await call('PUT', '/tcg/styles', 'jeton-ada', { scope: 'card', ownerId: card.body.id, rarity: 'epic', mode: 'classic', css: 'a { color: blue }' });
    assert.equal(own.status, 200);
    assert.deepEqual(
      own.body.styles.find((style: { scope: string }) => style.scope === 'card'),
      { scope: 'card', ownerId: card.body.id, rarity: null, mode: null, css: 'a { color: blue }', updatedAt: own.body.styles[0].updatedAt },
    );

    const reloaded = await call('GET', '/tcg', 'jeton-ada');
    assert.equal(reloaded.body.styles.length, 3);
    assert.equal(reloaded.body.styles.find((style: { scope: string }) => style.scope === 'global').css, css);

    const external = await call('PUT', '/tcg/styles', 'jeton-ada', { scope: 'global', rarity: 'rare', mode: 'classic', css: 'a { background: url(https://exemple.fr/x.png) }' });
    assert.equal(external.status, 400);
    assert.match(external.body.error, /ressource externe/);
    assert.equal((await call('PUT', '/tcg/styles', 'jeton-ada', { scope: 'global', rarity: 'rare', mode: 'classic', css: '@import "x.css";' })).status, 400);
    assert.equal((await call('PUT', '/tcg/styles', 'jeton-ada', { scope: 'set', ownerId: '0'.repeat(24), rarity: 'rare', mode: 'classic', css: 'a { color: red }' })).status, 404);
    assert.equal((await call('PUT', '/tcg/styles', 'jeton-ada', { scope: 'set', rarity: 'rare', mode: 'classic', css: 'a { color: red }' })).status, 400);
    assert.equal((await call('PUT', '/tcg/styles', 'jeton-ada', { scope: 'global', rarity: 'rare', mode: 'classic', css: 'a { color: red }', extra: 1 })).status, 400);

    const removed = await call('PUT', '/tcg/styles', 'jeton-ada', { scope: 'global', rarity: 'rare', mode: 'classic', css: null });
    assert.equal(removed.status, 200);
    assert.equal(removed.body.styles.length, 2);
    assert.equal((await call('DELETE', `/tcg/cards/${card.body.id}`, 'jeton-ada')).status, 200);
    const left = await call('GET', '/tcg', 'jeton-ada');
    assert.deepEqual(left.body.styles.map((style: { scope: string }) => style.scope), ['set']);
  } finally {
    close();
  }
});

test('atelier TCG : un admin crée un booster, le met en vente une fois la série remplie et règle la limite de la boutique', async () => {
  const { call, close } = await server();
  try {
    const set = await call('POST', '/tcg/sets', 'jeton-ada', { code: 'ORI', name: 'Origines', accentColor: '#f5c451', status: 'active' });
    const draft = await call('POST', '/tcg/boosters', 'jeton-ada', { name: 'Booster Origines', setIds: [set.body.id], price: 25 });
    assert.equal(draft.status, 200);
    assert.equal(draft.body.slots.length, 5);
    assert.equal(draft.body.status, 'draft');

    const empty = await call('PUT', `/tcg/boosters/${draft.body.id}`, 'jeton-ada', { status: 'active' });
    assert.equal(empty.status, 409);

    await call('POST', `/tcg/sets/${set.body.id}/cards`, 'jeton-ada', { number: 1, title: 'Le Feu de camp', categoryLabel: 'REF', rarity: 'common' });
    const active = await call('PUT', `/tcg/boosters/${draft.body.id}`, 'jeton-ada', { status: 'active' });
    assert.equal(active.status, 200);
    assert.equal(active.body.poolSize, 1);
    assert.equal((await call('PUT', `/tcg/boosters/${draft.body.id}`, 'jeton-ada', { status: 'draft' })).status, 409);
    assert.equal((await call('DELETE', `/tcg/boosters/${draft.body.id}`, 'jeton-ada')).status, 409);
    const reweighted = [...active.body.slots.slice(0, 4), { weights: [{ rarity: 'common', weight: 1 }] }];
    assert.equal((await call('PUT', `/tcg/boosters/${draft.body.id}`, 'jeton-ada', { slots: reweighted })).status, 409, 'taux figés une fois publié');
    assert.equal((await call('PUT', `/tcg/boosters/${draft.body.id}`, 'jeton-ada', { name: 'Booster Origines ✨' })).status, 200);

    const listed = await call('GET', '/tcg/boosters', 'jeton-ada');
    assert.equal(listed.body.length, 1);

    const limit = await call('PUT', '/tcg/config', 'jeton-ada', { shopWeeklyLimit: 6 });
    assert.equal(limit.status, 200);
    assert.equal(limit.body.shopWeeklyLimit, 6);
    assert.equal((await call('PUT', '/tcg/config', 'jeton-ada', { shopWeeklyLimit: -1 })).status, 400);
  } finally {
    close();
  }
});
