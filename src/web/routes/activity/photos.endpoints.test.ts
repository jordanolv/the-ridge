import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import type { BotClient } from '../../../bot/client';
import type { ActivityMembers } from '../../../features/activity/services/activity-members';
import { sanitizeMemberPhoto } from '../../../features/member-photos/services/photo-image';
import { ADA, ALICE, BOB, JORDAN, memberPhotosHarness } from '../../../features/member-photos/testing/member-photos-harness';
import { samplePhoto } from '../../../features/member-photos/testing/photo-samples';
import { photosEndpoints } from './photos.endpoints';

const OUTSIDER = '123456789012345678';
const TOKENS: Record<string, string> = { 'p-alice': ALICE, 'p-bob': BOB, 'p-jordan': JORDAN, 'p-ada': ADA, 'p-dehors': OUTSIDER };
const MEMBERS: Record<string, string> = { [ALICE]: 'Alice', [BOB]: 'Bob', [JORDAN]: 'Jordan', [ADA]: 'Ada (admin Discord)' };

const realFetch = globalThis.fetch;
before(() => {
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith('https://discord.com/api/v10/users/@me')) return realFetch(input, init);
    const id = TOKENS[new Headers(init?.headers).get('authorization')?.replace('Bearer ', '') ?? ''];
    return id ? Response.json({ id, username: id, global_name: null }) : new Response('{}', { status: 401 });
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = realFetch;
});

const members: ActivityMembers = {
  find: async userId => (MEMBERS[userId] ? { id: userId, username: userId, displayName: MEMBERS[userId] } : null),
};

async function server(options: Parameters<typeof memberPhotosHarness>[0] = {}) {
  const harness = memberPhotosHarness(options);
  const app = express();
  app.use(express.json());
  const router = express.Router();
  photosEndpoints(() => harness.service, () => members)(router, { client: {} as BotClient });
  app.use(router);
  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  const base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}/api/activity/photos`;
  const call = async (method: string, path: string, token?: string, body?: Buffer | object) => {
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    const payload = Buffer.isBuffer(body) ? body : body ? JSON.stringify(body) : undefined;
    if (body) headers['Content-Type'] = Buffer.isBuffer(body) ? 'image/jpeg' : 'application/json';
    const response = await realFetch(`${base}${path}`, { method, headers, body: payload });
    const type = response.headers.get('content-type') ?? '';
    return {
      status: response.status,
      headers: response.headers,
      body: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()),
    };
  };
  return { call, harness, close: () => (listening.close(), harness.cleanup()) };
}

const photo = (label: string) => Buffer.from(`photo-${label}`);

const ROUTES: [string, string][] = [
  ['GET', ''],
  ['PUT', '/0'],
  ['GET', '/0/file'],
  ['DELETE', ''],
  ['GET', '/review'],
  ['GET', `/review/${ALICE}`],
  ['GET', `/review/${ALICE}/files/0`],
  ['POST', `/review/${ALICE}/decision`],
];

test('toutes les routes : 401 sans session Discord, 403 hors du serveur, toujours en no-store', async () => {
  const { call, close } = await server();
  try {
    for (const [method, path] of ROUTES) {
      for (const token of [undefined, 'jeton-bidon']) assert.equal((await call(method, path, token)).status, 401, `${method} ${path}`);
      const outsider = await call(method, path, 'p-dehors');
      assert.equal(outsider.status, 403, `${method} ${path}`);
      assert.equal(outsider.headers.get('cache-control'), 'no-store');
    }
  } finally {
    close();
  }
});

test('validation : 403 pour tout membre, admin Discord compris, sauf le compte configuré', async () => {
  const { call, close } = await server();
  try {
    await call('PUT', '/0', 'p-alice', photo('alice-0'));
    await call('PUT', '/1', 'p-alice', photo('alice-1'));
    for (const token of ['p-alice', 'p-bob', 'p-ada']) {
      for (const [method, path] of ROUTES.filter(([, path]) => path.startsWith('/review'))) {
        const response = await call(method, path, token, method === 'POST' ? { decision: 'approve', revision: 2 } : undefined);
        assert.equal(response.status, 403, `${method} ${path} (${token})`);
        assert.equal(response.headers.get('cache-control'), 'no-store');
      }
      assert.equal((await call('GET', '', token)).body.reviewer, false);
    }

    assert.equal((await call('GET', '', 'p-jordan')).body.reviewer, true);
    const list = await call('GET', '/review', 'p-jordan');
    assert.deepEqual(list.body.members.map((member: { displayName: string }) => member.displayName), ['Alice']);
    const [{ generation, revision }] = list.body.members;
    const decided = await call('POST', `/review/${ALICE}/decision`, 'p-jordan', { decision: 'approve', generation, revision });
    assert.equal(decided.status, 200);
    assert.equal(decided.body.status, 'approved');
    assert.equal((await call('GET', '', 'p-alice')).body.status, 'approved');
  } finally {
    close();
  }
});

test('sans OWNER_DISCORD_ID, personne ne valide ni ne consulte les photos des autres', async () => {
  const { call, close } = await server({ reviewerId: undefined });
  try {
    await call('PUT', '/0', 'p-alice', photo('alice-0'));
    for (const token of ['p-jordan', 'p-ada']) {
      assert.equal((await call('GET', '/review', token)).status, 403);
      assert.equal((await call('GET', `/review/${ALICE}/files/0`, token)).status, 403);
    }
  } finally {
    close();
  }
});

test('isolation par compte : chacun ne télécharge que ses photos, servies en privé et sans exécution', async () => {
  const { call, close } = await server({ sanitize: sanitizeMemberPhoto });
  try {
    const uploaded = await call('PUT', '/0', 'p-alice', samplePhoto(900, 1200));
    assert.equal(uploaded.status, 200);
    assert.equal(uploaded.body.slots[0].photo.width, 900);

    const own = await call('GET', '/0/file', 'p-alice');
    assert.equal(own.status, 200);
    assert.equal(own.headers.get('content-type'), 'image/jpeg');
    assert.equal(own.headers.get('cache-control'), 'no-store');
    assert.equal(own.headers.get('x-content-type-options'), 'nosniff');
    assert.match(own.headers.get('content-security-policy') ?? '', /sandbox/);
    assert.equal((own.body as Buffer).subarray(0, 3).toString('hex'), 'ffd8ff');

    assert.equal((await call('GET', '/0/file', 'p-bob')).status, 404);
    assert.equal((await call('GET', '', 'p-bob')).body.status, 'empty');
    assert.equal((await call('GET', `/review/${ALICE}/files/0`, 'p-bob')).status, 403);
    const version = uploaded.body.slots[0].photo.version;
    assert.equal((await call('GET', `/review/${ALICE}/files/0?v=${version}`, 'p-jordan')).status, 200);
    assert.equal((await call('GET', `/review/${ALICE}/files/0?v=perimee`, 'p-jordan')).status, 404, 'une version périmée n’est jamais servie');
    assert.equal((await call('GET', `/review/${ALICE}/files/0`, 'p-jordan')).status, 404);

    const small = await call('PUT', '/1', 'p-alice', samplePhoto(500, 500));
    assert.equal(small.status, 422);
    assert.match(small.body.error, /trop petite/);
    const heavy = await call('PUT', '/1', 'p-alice', Buffer.alloc(11 * 1024 * 1024, 0xff));
    assert.equal(heavy.status, 413);
    const svg = await call('PUT', '/1', 'p-alice', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'));
    assert.equal(svg.status, 415);

    for (const truncated of [samplePhoto(900, 900).subarray(0, 500), samplePhoto(900, 900, 'webp').subarray(0, 200)]) {
      const response = await call('PUT', '/1', 'p-alice', truncated);
      assert.equal(response.status, 415);
      assert.match(response.body.error, /illisible/);
    }
    assert.equal((await call('GET', '', 'p-alice')).status, 200);

    const removed = await call('DELETE', '', 'p-alice');
    assert.equal(removed.body.status, 'empty');
    assert.equal((await call('GET', '/0/file', 'p-alice')).status, 404);
  } finally {
    close();
  }
});

test('stockage absent : la page répond, l’envoi est refusé avec un message clair', async () => {
  const { call, close } = await server({ root: null });
  try {
    const view = await call('GET', '', 'p-alice');
    assert.equal(view.status, 200);
    assert.equal(view.body.storage, 'unavailable');
    const upload = await call('PUT', '/0', 'p-alice', photo('alice-0'));
    assert.equal(upload.status, 503);
    assert.match(upload.body.error, /pas encore ouvert/);
  } finally {
    close();
  }
});
