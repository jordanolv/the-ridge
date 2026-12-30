import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RunSettlements } from './run-settlements';
import { RunTickets } from './run-tickets';

function setup(keepMs = 1_000) {
  let now = 0;
  const tickets = new RunTickets(10_000, () => now);
  const settlements = new RunSettlements<string>(tickets, keepMs, () => now);
  return { tickets, settlements, advance: (ms: number) => (now += ms) };
}

test('un renvoi de la même course retrouve le verdict sans rejuger', async () => {
  const { tickets, settlements } = setup();
  const ticket = tickets.issue('alice', 'meleze');
  let judged = 0;
  const judge = async () => `verdict-${++judged}`;
  assert.equal(await settlements.settle(ticket.runId, 'alice', judge), 'verdict-1');
  assert.equal(await settlements.settle(ticket.runId, 'alice', judge), 'verdict-1');
  assert.equal(judged, 1);
});

test('deux envois simultanés partagent un seul jugement', async () => {
  const { tickets, settlements } = setup();
  const ticket = tickets.issue('alice', 'meleze');
  let judged = 0;
  const judge = () => new Promise<string>(resolve => setTimeout(() => resolve(`verdict-${++judged}`), 5));
  const [first, second] = await Promise.all([settlements.settle(ticket.runId, 'alice', judge), settlements.settle(ticket.runId, 'alice', judge)]);
  assert.equal(first, 'verdict-1');
  assert.equal(second, 'verdict-1');
  assert.equal(judged, 1);
});

test("le verdict d'un joueur n'est pas rendu à un autre", async () => {
  const { tickets, settlements } = setup();
  const ticket = tickets.issue('alice', 'meleze');
  await settlements.settle(ticket.runId, 'alice', async () => 'ok');
  assert.equal(settlements.settle(ticket.runId, 'bob', async () => 'volé'), null);
});

test('un jugement qui échoue rend le ticket pour le renvoi suivant', async () => {
  const { tickets, settlements } = setup();
  const ticket = tickets.issue('alice', 'meleze');
  await assert.rejects(settlements.settle(ticket.runId, 'alice', async () => Promise.reject(new Error('Mongo indisponible')))!);
  assert.equal(await settlements.settle(ticket.runId, 'alice', async () => 'enfin'), 'enfin');
});

test('un échec ne ressuscite pas une course remplacée par un nouveau départ', async () => {
  const { tickets, settlements } = setup();
  const first = tickets.issue('alice', 'meleze');
  const failing = settlements.settle(first.runId, 'alice', async () => {
    tickets.issue('alice', 'ridge');
    throw new Error('Mongo indisponible');
  });
  await assert.rejects(failing!);
  assert.equal(settlements.settle(first.runId, 'alice', async () => 'rejoué'), null);
});

test('le verdict est oublié après le délai de garde', async () => {
  const { tickets, settlements, advance } = setup(1_000);
  const ticket = tickets.issue('alice', 'meleze');
  await settlements.settle(ticket.runId, 'alice', async () => 'ok');
  advance(1_001);
  assert.equal(settlements.settle(ticket.runId, 'alice', async () => 'encore'), null);
});

test('une course inconnue est refusée', () => {
  const { settlements } = setup();
  assert.equal(settlements.settle('inconnue', 'alice', async () => 'ok'), null);
});
