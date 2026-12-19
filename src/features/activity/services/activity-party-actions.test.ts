import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeParty, fakePartyActions, HIDDEN_CHANNEL } from '../testing/party-fakes';
import { changeParticipation } from './activity-party-actions';

test('rejoindre puis quitter une soirée : la carte renvoyée est celle du membre', async () => {
  const party = fakeParty({ participants: ['bob'] });
  const { deps, writes } = fakePartyActions([party]);
  const id = party._id.toString();

  const joined = await changeParticipation('join', id, 'alice', deps);
  assert.ok(joined.ok);
  assert.equal(joined.party.joined, true);
  assert.deepEqual(joined.party.participants.map(p => p.id), ['bob', 'alice']);

  const left = await changeParticipation('leave', id, 'alice', deps);
  assert.ok(left.ok);
  assert.equal(left.party.joined, false);
  assert.deepEqual(writes, ['join:alice', 'leave:alice']);
});

test('double clic : une seule inscription, le second appel explique pourquoi', async () => {
  const party = fakeParty();
  const { deps, writes } = fakePartyActions([party]);
  const id = party._id.toString();

  const results = await Promise.all([changeParticipation('join', id, 'alice', deps), changeParticipation('join', id, 'alice', deps)]);
  assert.deepEqual(results.map(r => r.ok).sort(), [false, true]);
  assert.deepEqual(results.find(r => !r.ok), { ok: false, reason: 'already-joined' });
  assert.deepEqual(writes, ['join:alice']);
});

test('dernière place disputée : un seul gagnant, l’autre apprend que c’est complet', async () => {
  const party = fakeParty({ maxSlots: 2, participants: ['carol'] });
  const { deps, writes } = fakePartyActions([party]);
  const id = party._id.toString();

  const [alice, bob] = await Promise.all([changeParticipation('join', id, 'alice', deps), changeParticipation('join', id, 'bob', deps)]);
  assert.deepEqual([alice.ok, bob.ok].sort(), [false, true]);
  assert.deepEqual((alice.ok ? bob : alice), { ok: false, reason: 'full' });
  assert.equal(writes.length, 1);
  assert.equal(party.participants.length, 2);
});

test('soirée terminée, inconnue, ou membre qui ne voit pas le salon : rien n’est écrit', async () => {
  const ended = fakeParty({ status: 'ended' });
  const hidden = fakeParty({ channelId: HIDDEN_CHANNEL });
  const { deps, writes } = fakePartyActions([ended, hidden], (_user, channel) => channel !== HIDDEN_CHANNEL);

  assert.deepEqual(await changeParticipation('join', ended._id.toString(), 'alice', deps), { ok: false, reason: 'ended' });
  assert.deepEqual(await changeParticipation('leave', ended._id.toString(), 'alice', deps), { ok: false, reason: 'ended' });
  assert.deepEqual(await changeParticipation('join', hidden._id.toString(), 'alice', deps), { ok: false, reason: 'forbidden' });
  assert.deepEqual(await changeParticipation('join', 'pas-un-id', 'alice', deps), { ok: false, reason: 'not-found' });
  assert.deepEqual(writes, []);
});

test('quitter une soirée où l’on n’est pas inscrit : refus propre', async () => {
  const party = fakeParty({ participants: ['bob'] });
  const { deps, writes } = fakePartyActions([party]);
  assert.deepEqual(await changeParticipation('leave', party._id.toString(), 'alice', deps), { ok: false, reason: 'not-joined' });
  assert.deepEqual(party.participants, ['bob']);
  assert.deepEqual(writes, []);
});
