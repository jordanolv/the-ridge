import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { realFetch, stubDiscordIdentity } from '../../../features/activity/testing/activity-fakes';
import type { ArenaSummary } from '../../../features/arena/arena.types';
import { findDiscipline } from '../../../features/arena/disciplines';
import { ARCHETYPES, DEFAULT_CAR } from '../../../features/arena/modules/rocket-league/rocket-league.rules';
import { rocketLeague } from '../../../features/arena/modules/rocket-league/rocket-league.module';
import { arenaHarness, kickoffLaunch } from '../../../features/arena/testing/arena-fakes';
import { registerArenaEndpoints } from './arena.endpoints';

stubDiscordIdentity();

async function startServer(enabled = true) {
  const harness = arenaHarness();
  const discipline = { ...rocketLeague, enabled: () => enabled };
  const app = express();
  app.use(express.json());
  const router = express.Router();
  registerArenaEndpoints(router, {
    discipline: id => (findDiscipline(id) === rocketLeague ? discipline : null),
    service: () => harness.player,
    isMember: async id => id !== 'eve',
  });
  app.use(router);
  const listening = app.listen(0);
  await new Promise(resolve => listening.once('listening', resolve));
  const base = `http://127.0.0.1:${(listening.address() as AddressInfo).port}`;
  const call = (path: string, token: string | null, init: RequestInit = {}) =>
    realFetch(`${base}${path}`, {
      ...init,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    });
  return { harness, call, close: () => listening.close() };
}

test('GET /api/activity/arena/:discipline : 401 sans jeton, 403 hors serveur, 404 discipline coupée ou inconnue, 200 privé sinon', async () => {
  const { call, close } = await startServer();
  try {
    assert.equal((await call('/api/activity/kickoff', null)).status, 401);
    assert.equal((await call('/api/activity/kickoff', 'jeton-eve')).status, 403);
    const ok = await call('/api/activity/kickoff', 'jeton-alice');
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('cache-control'), 'private, no-store');
    const body = (await ok.json()) as ArenaSummary;
    assert.equal(body.edition, null);
    assert.equal(body.me.antiSpoiler, true);
    assert.equal(body.discipline.id, 'rocket-league');
    assert.equal((await call('/api/activity/arena/rocket-league', 'jeton-alice')).status, 200);
    assert.equal((await call('/api/activity/arena/kickoff', 'jeton-alice')).status, 200);
    assert.equal((await call('/api/activity/arena/mma', 'jeton-alice')).status, 404);
  } finally {
    close();
  }
  const disabled = await startServer(false);
  try {
    assert.equal((await disabled.call('/api/activity/kickoff', 'jeton-alice')).status, 404);
  } finally {
    disabled.close();
  }
});

test('création, inscription et replay passent par l’API', async () => {
  const { harness, call, close } = await startServer();
  try {
    await harness.lifecycle.launch(kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8 }));
    const cheat = await call('/api/activity/kickoff/profile', 'jeton-alice', { method: 'PUT', body: JSON.stringify({ stats: { shooting: 10, aerial: 10, demo: 10, defense: 10, speed: 10 }, car: DEFAULT_CAR }) });
    assert.equal(cheat.status, 400);
    const early = await call('/api/activity/kickoff/registration', 'jeton-alice', { method: 'POST', body: JSON.stringify({ action: 'join' }) });
    assert.equal(early.status, 409);

    const saved = await call('/api/activity/arena/rocket-league/profile', 'jeton-alice', { method: 'PUT', body: JSON.stringify({ stats: ARCHETYPES[1].stats, car: DEFAULT_CAR }) });
    assert.equal(saved.status, 200);
    const joined = await call('/api/activity/arena/rocket-league/registration', 'jeton-alice', { method: 'POST', body: JSON.stringify({ action: 'join' }) });
    assert.deepEqual(await joined.json(), { registered: true, entrants: 1 });

    await harness.lifecycle.forceNext();
    await harness.lifecycle.forceNext();
    assert.equal((await call('/api/activity/kickoff/matches/nope', 'jeton-alice')).status, 400);
    const detail = await call('/api/activity/kickoff/matches/s0m0', 'jeton-alice');
    assert.equal(detail.status, 200);
    assert.equal(detail.headers.get('content-encoding'), 'gzip');
    assert.ok(((await detail.json()) as { games: unknown[] }).games.length > 0);
    const revealed = await call('/api/activity/kickoff/reveal', 'jeton-alice', { method: 'POST', body: JSON.stringify({ matchId: 's0m0' }) });
    assert.deepEqual(await revealed.json(), { revealed: 1 });
    assert.equal((await call('/api/activity/kickoff/matches/s0m0?edition=nope', 'jeton-alice')).status, 400);
    assert.equal((await call('/api/activity/kickoff/reveal', 'jeton-alice', { method: 'POST', body: JSON.stringify({ all: true, editionId: 'nope' }) })).status, 400);
    assert.equal((await call('/api/activity/kickoff/conceal', 'jeton-alice', { method: 'POST', body: JSON.stringify({ editionId: 'nope' }) })).status, 400);
    const concealed = await call('/api/activity/kickoff/conceal', 'jeton-alice', { method: 'POST', body: JSON.stringify({}) });
    assert.equal(concealed.status, 200);
    assert.ok(((await concealed.json()) as { concealed: number }).concealed > 0);

    await harness.lifecycle.forceNext();
    const hidden = await call('/api/activity/kickoff/matches/s1m1', 'jeton-alice');
    assert.equal(hidden.status, 409);
    assert.equal(((await hidden.json()) as { reason: string }).reason, 'hidden');
    const spoiler = await call('/api/activity/kickoff/spoiler', 'jeton-alice', { method: 'PUT', body: JSON.stringify({ enabled: 'non' }) });
    assert.equal(spoiler.status, 400);
  } finally {
    close();
  }
});
