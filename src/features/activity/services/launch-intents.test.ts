import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAUNCH_INTENT_TTL_MS, LaunchIntentStore } from './launch-intents';

const SALON = { guildId: 'g1', channelId: 'c1' };
const AUTRE_SALON = { guildId: 'g1', channelId: 'c2' };
const packs = { view: 'packs', params: {} };
const stats = { view: 'stats', params: {} };

function store() {
  let now = 1_000;
  const intents = new LaunchIntentStore(() => now);
  return { intents, advance: (ms: number) => (now += ms) };
}

test('une intention ne se consomme qu’une fois, par son auteur, dans son salon', () => {
  const { intents } = store();
  intents.record('alice', SALON, packs);

  assert.equal(intents.consume('bob', SALON), null);
  assert.equal(intents.consume('alice', AUTRE_SALON), null);
  assert.equal(intents.consume('alice', { guildId: 'g2', channelId: 'c1' }), null);
  assert.deepEqual(intents.consume('alice', SALON), packs);
  assert.equal(intents.consume('alice', SALON), null);
});

test('deux membres qui cliquent en même temps dans le même salon gardent chacun leur vue', () => {
  const { intents } = store();
  intents.record('alice', SALON, packs);
  intents.record('bob', SALON, stats);

  assert.deepEqual(intents.consume('bob', SALON), stats);
  assert.deepEqual(intents.consume('alice', SALON), packs);
});

test('passé le délai, l’intention ne mène plus nulle part', () => {
  const { intents, advance } = store();
  intents.record('alice', SALON, packs);
  advance(LAUNCH_INTENT_TTL_MS);
  assert.equal(intents.consume('alice', SALON), null);
});

test('un nouveau clic remplace le précédent dans le même salon', () => {
  const { intents } = store();
  intents.record('alice', SALON, packs);
  intents.record('alice', SALON, stats);
  assert.deepEqual(intents.consume('alice', SALON), stats);
});

test('écarter une intention n’efface pas un clic plus récent', () => {
  const { intents } = store();
  const premiere = intents.record('alice', SALON, packs);
  intents.record('alice', SALON, stats);
  intents.discard(premiere);
  assert.deepEqual(intents.consume('alice', SALON), stats);

  const seule = intents.record('alice', SALON, packs);
  intents.discard(seule);
  assert.equal(intents.consume('alice', SALON), null);
});
