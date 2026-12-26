import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { realFetch } from '../../../../features/activity/testing/activity-fakes';
import { rocketLeague } from '../../../../features/arena/modules/rocket-league/rocket-league.module';
import { ArenaAdminService } from '../../../../features/arena/services/arena-admin.service';
import { arenaHarness, kickoffLaunch } from '../../../../features/arena/testing/arena-fakes';
import { registerArenaAdminRoutes } from './arena.admin';

async function startServer(enabled: boolean) {
  const harness = arenaHarness();
  const discipline = { ...rocketLeague, enabled: () => enabled };
  const admin = new ArenaAdminService({ ...harness, now: () => new Date('2026-12-24T10:00:00Z') });
  const router = express.Router();
  registerArenaAdminRoutes(router, '/arena', {
    disciplines: () => [discipline],
    discipline: id => (id === discipline.id ? discipline : null),
    service: () => admin,
  });
  const app = express();
  app.use(express.json());
  app.use(router);
  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  const base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
  const post = (path: string, body?: unknown) =>
    realFetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  return { harness, post, base, get: (path: string) => realFetch(`${base}${path}`), close: () => listening.close() };
}

const launch = kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z' });

test('admin Arène : une discipline désactivée ne se lance ni n’avance, mais se consulte et s’annule', async () => {
  const { harness, post, get, close } = await startServer(false);
  try {
    const refused = await post('/arena/rocket-league/launch', launch);
    assert.equal(refused.status, 409);
    assert.equal((await post('/arena/rocket-league/force')).status, 409);
    assert.equal(await harness.editions.active(), null);
    assert.equal(harness.announcer.calls.length, 0);
    assert.equal((await get('/arena/rocket-league')).status, 200);
    assert.equal((await post('/arena/rocket-league/cancel')).status, 200);
  } finally {
    close();
  }
  const live = await startServer(true);
  try {
    assert.equal((await live.post('/arena/rocket-league/launch', launch)).status, 200);
    assert.equal((await live.post('/arena/rocket-league/force')).status, 200);
  } finally {
    live.close();
  }
});

test('admin Arène : suppression d’une édition, refusée tant qu’elle est en cours', async () => {
  const { harness, post, base, close } = await startServer(true);
  const remove = (id: string) => realFetch(`${base}/arena/rocket-league/editions/${id}`, { method: 'DELETE' });
  try {
    assert.equal((await post('/arena/rocket-league/launch', launch)).status, 200);
    const edition = (await harness.editions.active())!;
    const refused = await remove(edition.id);
    assert.equal(refused.status, 409);
    assert.deepEqual(harness.channelCleanup.requested, []);
    assert.deepEqual(harness.channelCleanup.purged, []);
    assert.equal((await post('/arena/rocket-league/cancel')).status, 200);
    const deleted = await remove(edition.id);
    assert.equal(deleted.status, 200);
    assert.deepEqual(await deleted.json(), { alreadyDeleted: false, channels: { status: 'none', reason: null, keptCategory: false } });
    assert.deepEqual(harness.channelCleanup.requested, [edition.id]);
    assert.deepEqual(harness.channelCleanup.purged, [edition.id]);
    assert.equal((await remove(edition.id)).status, 200, 'une reprise après échec repasse par la même route');
  } finally {
    close();
  }
});
