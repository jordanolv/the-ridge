import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { fakeActivityClient, GUILD, realFetch, stubDiscordIdentity } from '../../../../features/activity/testing/activity-fakes';
import { fakeTcgAdminServices } from '../../../../features/tcg/testing/tcg-fakes';
import { FAKE_PHOTO } from '../../../../features/tcg/testing/tcg-illustration-fakes';
import { TCG_ILLUSTRATION_CONSENT_VERSION } from '../../../../features/tcg/tcg-illustration.types';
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

const MEMBER = '200000000000000002';
const ID = 'a'.repeat(24);

const ROUTES: [string, string][] = [
  ['GET', '/tcg/illustrations'],
  ['PUT', '/tcg/illustrations/catalog'],
  ['POST', '/tcg/illustrations/style-references'],
  ['DELETE', `/tcg/illustrations/style-references/${ID}`],
  ['POST', '/tcg/illustrations/subjects'],
  ['POST', `/tcg/illustrations/subjects/${MEMBER}/photos`],
  ['DELETE', `/tcg/illustrations/subjects/${MEMBER}/photos/${ID}`],
  ['DELETE', `/tcg/illustrations/subjects/${MEMBER}`],
  ['POST', '/tcg/illustrations/estimate'],
  ['POST', '/tcg/illustrations/lots'],
  ['GET', `/tcg/illustrations/lots/${ID}`],
  ['POST', `/tcg/illustrations/lots/${ID}/cancel`],
  ['POST', `/tcg/illustrations/items/${ID}/review`],
  ['GET', `/tcg/illustrations/items/${ID}/estimate`],
  ['POST', `/tcg/illustrations/items/${ID}/regenerate`],
  ['POST', `/tcg/illustrations/items/${ID}/assign`],
  ['GET', `/tcg/illustrations/files/${ID}`],
];

const isUpload = (path: string) => path.endsWith('/photos') || path.endsWith('/style-references');

async function server() {
  const tcg = fakeTcgAdminServices(GUILD);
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
      headers['Content-Type'] = 'image/jpeg';
      payload = body;
    } else if (body) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const response = await realFetch(`${base}${path}`, { method, headers, body: payload });
    const raw = Buffer.from(await response.arrayBuffer());
    let json: Record<string, any> | null = null;
    try {
      json = JSON.parse(raw.toString());
    } catch {
      json = null;
    }
    return { status: response.status, headers: response.headers, raw, body: json as Record<string, any> };
  };
  return { call, tcg, close: () => listening.close() };
}

test('illustrations admin : chaque route répond 401 sans session et 403 à un non-admin, sans rien écrire ni appeler Gemini', async () => {
  const { call, tcg, close } = await server();
  try {
    for (const [method, path] of ROUTES) {
      const body = isUpload(path) ? FAKE_PHOTO : { memberId: MEMBER, displayName: 'Membre fictif', consent: true, consentVersion: TCG_ILLUSTRATION_CONSENT_VERSION, confirm: true };
      for (const token of [undefined, 'jeton-bidon']) {
        const response = await call(method, path, token, method === 'GET' ? undefined : body);
        assert.equal(response.status, 401, `${method} ${path}`);
        assert.equal(response.headers.get('cache-control'), 'no-store');
      }
      for (const token of ['jeton-bob', 'jeton-intrus', 'jeton-etranger']) {
        const response = await call(method, path, token, method === 'GET' ? undefined : body);
        assert.equal(response.status, 403, `${method} ${path} (${token})`);
        assert.deepEqual(Object.keys(response.body), ['error']);
      }
    }
    assert.equal(tcg.illustrations.store.subjectRows.length, 0);
    assert.equal(tcg.illustrations.store.fileRows.length, 0);
    assert.equal(tcg.illustrations.provider.created.length, 0);
  } finally {
    close();
  }
});

test('illustrations admin : consentement, photo privée servie aux seuls admins, estimation puis lot confirmé', async () => {
  const { call, tcg, close } = await server();
  try {
    const studio = await call('GET', '/tcg/illustrations', 'jeton-ada');
    assert.equal(studio.status, 200);
    assert.equal(studio.body.consent.version, TCG_ILLUSTRATION_CONSENT_VERSION);
    assert.equal(studio.body.provider.name, 'gemini');
    assert.equal(JSON.stringify(studio.body).includes('GEMINI_API_KEY='), false);

    assert.equal((await call('POST', `/tcg/illustrations/subjects/${MEMBER}/photos`, 'jeton-ada', FAKE_PHOTO)).status, 404);
    const subject = await call('POST', '/tcg/illustrations/subjects', 'jeton-ada', { memberId: MEMBER, displayName: 'Membre fictif', consent: true, consentVersion: TCG_ILLUSTRATION_CONSENT_VERSION });
    assert.equal(subject.status, 200);
    assert.equal(subject.body.consent.confirmedBy, 'ada');

    const photo = await call('POST', `/tcg/illustrations/subjects/${MEMBER}/photos`, 'jeton-ada', FAKE_PHOTO);
    assert.equal(photo.status, 200);
    const svg = await call('POST', `/tcg/illustrations/subjects/${MEMBER}/photos`, 'jeton-ada', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'));
    assert.equal(svg.status, 415);
    const tooBig = await call('POST', `/tcg/illustrations/subjects/${MEMBER}/photos`, 'jeton-ada', Buffer.alloc(10 * 1024 * 1024 + 70 * 1024));
    assert.equal(tooBig.status, 413);

    const path = photo.body.url.replace('/api/activity/admin', '');
    assert.equal((await call('GET', path)).status, 401);
    assert.equal((await call('GET', path, 'jeton-bob')).status, 403);
    const served = await call('GET', path, 'jeton-ada');
    assert.equal(served.status, 200);
    assert.equal(served.headers.get('content-type'), 'image/jpeg');
    assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(served.headers.get('cache-control'), 'no-store');
    assert.match(served.headers.get('content-security-policy') ?? '', /sandbox/);
    assert.equal(served.raw.toString().startsWith('normalise:'), true);

    const plan = { kind: 'pilot', memberIds: [MEMBER], sceneIds: ['camp-de-base', 'refuge'], rarities: ['legendary'], framings: ['fullArt', 'classic'], variants: 1 };
    const estimate = await call('POST', '/tcg/illustrations/estimate', 'jeton-ada', { plan });
    assert.equal(estimate.status, 200);
    assert.equal(estimate.body.imageCount, 4);
    assert.equal(estimate.body.combinations, 4);
    assert.ok(estimate.body.totalUsd > 0);

    assert.equal((await call('POST', '/tcg/illustrations/lots', 'jeton-ada', { requestId: 'demande-route-1', plan, expectedTotalUsd: estimate.body.totalUsd })).status, 400);
    assert.equal((await call('POST', '/tcg/illustrations/lots', 'jeton-ada', { requestId: 'demande-route-1', plan, confirm: true, expectedTotalUsd: 0 })).status, 409);
    const lot = await call('POST', '/tcg/illustrations/lots', 'jeton-ada', { requestId: 'demande-route-1', plan, confirm: true, expectedTotalUsd: estimate.body.totalUsd });
    assert.equal(lot.status, 200);
    assert.equal(lot.body.items.length, 4);
    assert.equal(lot.body.lot.createdBy, 'ada');
    assert.equal(tcg.illustrations.provider.created.length, 0);

    const removed = await call('DELETE', `/tcg/illustrations/subjects/${MEMBER}`, 'jeton-ada');
    assert.equal(removed.status, 200);
    assert.equal(removed.body.photosDeleted, 1);
    assert.equal((await call('GET', path, 'jeton-ada')).status, 404);
    const after = await call('GET', `/tcg/illustrations/lots/${lot.body.lot.id}`, 'jeton-ada');
    assert.ok(after.body.items.every((item: { status: string }) => item.status === 'cancelled'));
  } finally {
    close();
  }
});
