import test from 'node:test';
import assert from 'node:assert/strict';
import { clientAddress, LoginThrottle } from './login-throttle';

const request = (remoteAddress: string, forwardedFor?: string) => ({
  socket: { remoteAddress },
  headers: forwardedFor === undefined ? {} : { 'x-forwarded-for': forwardedFor },
}) as unknown as Parameters<typeof clientAddress>[0];

test('derrière Traefik, l’adresse comptée est le premier saut public de X-Forwarded-For', () => {
  assert.equal(clientAddress(request('::ffff:10.0.1.5', '203.0.113.7')), '203.0.113.7');
  assert.equal(clientAddress(request('172.18.0.2', '198.51.100.1, 203.0.113.7, 10.0.0.3')), '203.0.113.7');
  assert.equal(clientAddress(request('10.0.1.5')), '10.0.1.5');
});

test('un appel direct ne choisit pas son adresse en posant X-Forwarded-For', () => {
  assert.equal(clientAddress(request('203.0.113.9', '1.2.3.4')), '203.0.113.9');
});

test('dix échecs bloquent cette adresse pour la fenêtre, pas les autres ; une réussite remet à zéro', () => {
  let now = 0;
  const throttle = new LoginThrottle({ maxFailures: 10, windowMs: 15 * 60_000, now: () => now });
  for (let attempt = 0; attempt < 9; attempt++) throttle.fail('a');
  assert.equal(throttle.retryAfter('a'), 0);
  throttle.fail('a');
  assert.equal(throttle.retryAfter('a'), 900);
  assert.equal(throttle.retryAfter('b'), 0);

  now = 15 * 60_000;
  assert.equal(throttle.retryAfter('a'), 0);

  for (let attempt = 0; attempt < 9; attempt++) throttle.fail('b');
  throttle.succeed('b');
  throttle.fail('b');
  assert.equal(throttle.retryAfter('b'), 0);
});
