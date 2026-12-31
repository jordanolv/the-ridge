import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ActivityUser } from '../activity.types';
import { renderMentions } from '../../../web/logs-render';
import {
  ACTIVITY_LAUNCH_LOG_COOLDOWN_MS,
  ACTIVITY_LAUNCH_LOG_KIND,
  ActivityLaunchLogger,
  type ActivityLaunchLogEntry,
} from './activity-launch-log';

const ALICE: ActivityUser = { id: '111111111111111111', username: 'alice', displayName: 'Alice' };
const BOB: ActivityUser = { id: '222222222222222222', username: 'bob', displayName: 'Bob' };

const USERS_BY_TOKEN: Record<string, ActivityUser> = {
  'token-alice': ALICE,
  'token-alice-2': ALICE,
  'token-bob': BOB,
};

test('journalise le lancement de l’Activity au format des logs admin', async () => {
  const recorded: ActivityLaunchLogEntry[] = [];
  const logger = new ActivityLaunchLogger({
    identify: async token => USERS_BY_TOKEN[token] ?? null,
    record: async entry => { recorded.push(entry); },
    now: () => 1_000,
  });

  const logged = await logger.logForToken('token-alice');
  assert.equal(logged, true);
  assert.deepEqual(recorded, [
    {
      level: 'info',
      kind: ACTIVITY_LAUNCH_LOG_KIND,
      feature: 'activity',
      title: 'Activity lancée',
      userId: ALICE.id,
      message: `<@${ALICE.id}> a lancé l'Activity`,
    },
  ]);

  const rendered = renderMentions(recorded[0].message, {
    users: new Map([[ALICE.id, 'Alice']]),
    channels: new Map(),
    roles: new Map(),
  });
  assert.equal(rendered, "@Alice a lancé l'Activity");
});

test('anti-spam par membre : ignore les relances rapides mais journalise un autre membre et après le délai', async () => {
  let clock = 10_000;
  const recorded: ActivityLaunchLogEntry[] = [];
  const logger = new ActivityLaunchLogger({
    identify: async token => USERS_BY_TOKEN[token] ?? null,
    record: async entry => { recorded.push(entry); },
    now: () => clock,
    cooldownMs: ACTIVITY_LAUNCH_LOG_COOLDOWN_MS,
  });

  assert.equal(await logger.logForToken('token-alice'), true);
  clock += ACTIVITY_LAUNCH_LOG_COOLDOWN_MS - 1;
  assert.equal(await logger.logForToken('token-alice-2'), false);
  assert.equal(await logger.logForToken('token-bob'), true);

  clock += 1;
  assert.equal(await logger.logForToken('token-alice-2'), true);

  assert.deepEqual(
    recorded.map(entry => entry.userId),
    [ALICE.id, BOB.id, ALICE.id],
  );
});

test('deux lancements simultanés du même membre ne créent qu’une seule entrée', async () => {
  let releaseRecord!: () => void;
  const recordGate = new Promise<void>(resolve => { releaseRecord = resolve; });
  const recorded: ActivityLaunchLogEntry[] = [];

  const logger = new ActivityLaunchLogger({
    identify: async token => USERS_BY_TOKEN[token] ?? null,
    record: async entry => {
      await recordGate;
      recorded.push(entry);
    },
    now: () => 5_000,
  });

  const first = logger.logForToken('token-alice');
  const second = logger.logForToken('token-alice-2');
  releaseRecord();

  assert.deepEqual(await Promise.all([first, second]), [true, false]);
  assert.equal(recorded.length, 1);
});

test('un échec d’identification ou d’écriture ne lève jamais et libère le délai si l’écriture échoue', async () => {
  let shouldFailRecord = true;
  const recorded: ActivityLaunchLogEntry[] = [];
  const logger = new ActivityLaunchLogger({
    identify: async token => {
      if (token === 'throw') throw new Error('discord down');
      return USERS_BY_TOKEN[token] ?? null;
    },
    record: async entry => {
      if (shouldFailRecord) throw new Error('mongo down');
      recorded.push(entry);
    },
    now: () => 1_000,
  });

  assert.equal(await logger.logForToken('unknown'), false);
  assert.equal(await logger.logForToken('throw'), false);
  assert.equal(await logger.logForToken('token-alice'), false);
  assert.equal(recorded.length, 0);

  shouldFailRecord = false;
  assert.equal(await logger.logForToken('token-alice'), true);
  assert.equal(recorded.length, 1);
});
