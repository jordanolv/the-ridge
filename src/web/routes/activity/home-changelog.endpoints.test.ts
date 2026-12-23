import assert from 'node:assert/strict';
import express from 'express';
import { afterEach, test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { ActivityHomeService } from '../../../features/activity/services/activity-home.service';
import { ActivityChangelogService } from '../../../features/activity/services/activity-changelog.service';
import { fakeActivityClient, realFetch, stubDiscordIdentity } from '../../../features/activity/testing/activity-fakes';
import activityRoute from '../activity.route';
import type { ChangelogSummary, HomeSummary } from '../../../features/activity/activity.types';

const originalHomeSummary = ActivityHomeService.summary;
const originalChangelogSummary = ActivityChangelogService.summary;

afterEach(() => {
  globalThis.fetch = realFetch;
  ActivityHomeService.summary = originalHomeSummary;
  ActivityChangelogService.summary = originalChangelogSummary;
});

async function withServer(run: (baseUrl: string) => Promise<void>): Promise<void> {
  const app = express();
  app.use(express.json());
  app.use(activityRoute(fakeActivityClient));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

test('GET /api/activity/home et /api/activity/changelog exigent requireActivityUser et servent le membre authentifié', async () => {
  stubDiscordIdentity();

  const seenHomeUsers: string[] = [];
  const seenChangelogUsers: string[] = [];

  ActivityHomeService.summary = async user => {
    seenHomeUsers.push(user.id);
    return {
      user,
      profile: null,
      peakHunters: {
        owned: 0,
        total: 289,
        byRarity: [],
        packs: { sentier: 0, falaise: 0, sommet: 0 },
        expeditions: { sentier: 0, falaise: 0, sommet: 0 },
        fragments: 0,
        fragmentsPerExpedition: 20,
      },
      nextParty: null,
      actions: [],
      emptyState: { variant: 'new-member', title: 'Bienvenue', description: 'Début', tips: [] },
      latestVersion: '1.14.1',
      availableViews: ['home', 'discover'],
      isAdmin: false,
      tcgEnabled: false,
    } satisfies HomeSummary;
  };

  ActivityChangelogService.summary = async user => {
    seenChangelogUsers.push(user.id);
    return {
      latestVersion: '1.14.1',
      latest: null,
      history: [],
      guide: [],
    } satisfies ChangelogSummary;
  };

  await withServer(async baseUrl => {
    const unauthHome = await realFetch(`${baseUrl}/api/activity/home`);
    assert.equal(unauthHome.status, 401);

    const unauthChangelog = await realFetch(`${baseUrl}/api/activity/changelog`);
    assert.equal(unauthChangelog.status, 401);

    const homeRes = await realFetch(`${baseUrl}/api/activity/home`, {
      headers: { Authorization: 'Bearer jeton-alice' },
    });
    assert.equal(homeRes.status, 200);
    const homeBody = (await homeRes.json()) as HomeSummary;
    assert.equal(homeBody.user.id, 'alice');
    assert.equal(homeBody.latestVersion, '1.14.1');

    const changelogRes = await realFetch(`${baseUrl}/api/activity/changelog`, {
      headers: { Authorization: 'Bearer jeton-bob' },
    });
    assert.equal(changelogRes.status, 200);
    const changelogBody = (await changelogRes.json()) as ChangelogSummary;
    assert.equal(changelogBody.latestVersion, '1.14.1');
  });

  assert.deepEqual(seenHomeUsers, ['alice']);
  assert.deepEqual(seenChangelogUsers, ['bob']);
});
