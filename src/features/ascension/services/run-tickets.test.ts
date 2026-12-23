import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RunTickets } from './run-tickets';

function store(ttl = 1_000) {
  let now = 0;
  return { tickets: new RunTickets(ttl, () => now), advance: (ms: number) => (now += ms) };
}

test('un ticket se rend une seule fois', () => {
  const { tickets } = store();
  const ticket = tickets.issue('alice', 'ridge-1');
  assert.deepEqual(tickets.redeem(ticket.runId, 'alice'), ticket);
  assert.equal(tickets.redeem(ticket.runId, 'alice'), null);
});

test("le ticket d'un autre joueur est refusé sans être grillé", () => {
  const { tickets } = store();
  const ticket = tickets.issue('alice', 'ridge-1');
  assert.equal(tickets.redeem(ticket.runId, 'bob'), null);
  assert.ok(tickets.redeem(ticket.runId, 'alice'));
});

test('un nouveau départ annule la course précédente', () => {
  const { tickets } = store();
  const first = tickets.issue('alice', 'ridge-1');
  const second = tickets.issue('alice', 'ridge-1');
  assert.equal(tickets.redeem(first.runId, 'alice'), null);
  assert.ok(tickets.redeem(second.runId, 'alice'));
});

test('les courses de joueurs différents coexistent', () => {
  const { tickets } = store();
  const alice = tickets.issue('alice', 'ridge-1');
  const bob = tickets.issue('bob', 'ridge-1');
  assert.ok(tickets.redeem(alice.runId, 'alice'));
  assert.ok(tickets.redeem(bob.runId, 'bob'));
});

test('un ticket expiré est refusé', () => {
  const { tickets, advance } = store(1_000);
  const ticket = tickets.issue('alice', 'ridge-1');
  advance(1_001);
  assert.equal(tickets.redeem(ticket.runId, 'alice'), null);
});

test("le ticket garde l'heure de départ côté serveur", () => {
  const { tickets, advance } = store();
  advance(500);
  assert.equal(tickets.issue('alice', 'ridge-1').issuedAt, 500);
});
