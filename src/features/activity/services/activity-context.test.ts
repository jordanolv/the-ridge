import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveActivityContext, type ActivityContextDeps, type InstanceLookup } from './activity-context';

const GUILD = '111111111111111111';
const VOICE = '222222222222222222';
const TEXT = '333333333333333333';
const claimed = { instanceId: 'i-123-gc-1', guildId: GUILD, channelId: VOICE };

function deps(lookups: InstanceLookup[], canAccess: ActivityContextDeps['canAccess'] = async () => true) {
  const calls: boolean[] = [];
  const queue = [...lookups];
  return {
    calls,
    deps: {
      async lookupInstance(_id: string, { fresh }: { fresh: boolean }) {
        calls.push(fresh);
        return queue.length > 1 ? queue.shift()! : queue[0];
      },
      canAccess,
    } satisfies ActivityContextDeps,
  };
}

const found = (userIds: string[], channelId = VOICE, guildId: string | null = GUILD): InstanceLookup => ({ status: 'found', guildId, channelId, userIds });

test('le salon vient de Discord, pas de ce qu’annonce l’Activity', async () => {
  const { deps: d } = deps([found(['alice'], TEXT)]);
  assert.deepEqual(await resolveActivityContext('alice', claimed, d), { status: 'ok', scope: { guildId: GUILD, channelId: TEXT }, verified: true });
});

test('un membre absent de l’instance est refusé après une relecture fraîche', async () => {
  const { deps: d, calls } = deps([found(['bob']), found(['bob'])]);
  assert.deepEqual(await resolveActivityContext('alice', claimed, d), { status: 'denied' });
  assert.deepEqual(calls, [false, true]);
});

test('un membre arrivé depuis la mise en cache passe grâce à la relecture', async () => {
  const { deps: d } = deps([found(['bob']), found(['bob', 'alice'])]);
  assert.equal((await resolveActivityContext('alice', claimed, d)).status, 'ok');
});

test('instance inconnue, hors serveur ou identifiant douteux : refusés', async () => {
  assert.equal((await resolveActivityContext('alice', claimed, deps([{ status: 'unknown' }]).deps)).status, 'denied');
  assert.equal((await resolveActivityContext('alice', claimed, deps([found(['alice'], VOICE, null)]).deps)).status, 'denied');
  assert.equal((await resolveActivityContext('alice', { ...claimed, instanceId: '../x' }, deps([found(['alice'])]).deps)).status, 'denied');
  assert.equal((await resolveActivityContext('alice', { ...claimed, instanceId: undefined }, deps([found(['alice'])]).deps)).status, 'denied');
});

test('Discord muet : on s’en tient au salon annoncé, à condition qu’il soit bien formé', async () => {
  const unavailable: InstanceLookup = { status: 'unavailable' };
  assert.deepEqual(await resolveActivityContext('alice', claimed, deps([unavailable]).deps), {
    status: 'ok',
    scope: { guildId: GUILD, channelId: VOICE },
    verified: false,
  });
  assert.equal((await resolveActivityContext('alice', { ...claimed, channelId: ['x'] }, deps([unavailable]).deps)).status, 'denied');
  assert.equal((await resolveActivityContext('alice', { ...claimed, guildId: null }, deps([unavailable]).deps)).status, 'denied');
});

test('sans accès au serveur ou au salon, rien ne passe', async () => {
  const seen: unknown[] = [];
  const refuse = deps([found(['alice'])], async (userId, scope) => {
    seen.push([userId, scope]);
    return false;
  });
  assert.equal((await resolveActivityContext('alice', claimed, refuse.deps)).status, 'denied');
  assert.deepEqual(seen, [['alice', { guildId: GUILD, channelId: VOICE }]]);

  const broken = deps([found(['alice'])], async () => {
    throw new Error('gateway');
  });
  assert.equal((await resolveActivityContext('alice', claimed, broken.deps)).status, 'denied');
});
