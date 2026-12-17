import { test } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { OVERLAY_LOGIN_SCOPE, OVERLAY_MEMBER_SCOPE } from './overlay-auth.service';
import { AuthHarness, REDIRECT_URI, TEST_SECRET, authHarness, memberSession, pkcePair } from '../testing/overlay-auth-fakes';

const PORT = '51234';

function started(h: AuthHarness, challenge: string) {
  const start = h.auth.startLogin({ port: PORT, challenge });
  assert.ok(start.ok);
  const state = new URL(start.authorizeUrl).searchParams.get('state')!;
  return { nonce: start.nonce, state, url: new URL(start.authorizeUrl) };
}

async function signIn(h: AuthHarness, code: string) {
  const { verifier, challenge } = pkcePair();
  const { nonce, state } = started(h, challenge);
  const outcome = await h.auth.completeLogin({ code, state, cookieNonce: nonce });
  assert.equal(outcome.kind, 'loopback');
  const ticket = outcome.kind === 'loopback' ? new URL(outcome.url).searchParams.get('ticket') : null;
  assert.ok(ticket);
  const redeemed = await h.auth.redeem({ ticket, verifier });
  assert.ok(redeemed.ok);
  return redeemed.token;
}

test('le lien Discord ne demande que identify, avec le redirect du bot et un state signé', () => {
  const h = authHarness();
  const { url, state, nonce } = started(h, pkcePair().challenge);
  assert.equal(url.origin + url.pathname, 'https://discord.com/oauth2/authorize');
  assert.equal(url.searchParams.get('scope'), 'identify');
  assert.equal(url.searchParams.get('redirect_uri'), REDIRECT_URI);
  const claims = jwt.verify(state, TEST_SECRET) as Record<string, unknown>;
  assert.equal(claims.scope, OVERLAY_LOGIN_SCOPE);
  assert.equal(claims.nonce, nonce);
  assert.equal(claims.port, 51234);
});

test('port hors plage ou challenge mal formé : pas de connexion', () => {
  const h = authHarness();
  const { challenge } = pkcePair();
  for (const query of [{ port: '80', challenge }, { port: '70000', challenge }, { port: 'abc', challenge }, { port: PORT, challenge: 'court' }, {}]) {
    assert.equal(h.auth.startLogin(query).ok, false);
  }
});

test('state invalide : falsifié, expiré, autre portée ou cookie absent / différent, sans appel Discord', async () => {
  const h = authHarness();
  h.discord.user('code-a', 'a', 'Alpha');
  const { challenge } = pkcePair();
  const { nonce, state } = started(h, challenge);
  const forged = jwt.sign({ scope: OVERLAY_LOGIN_SCOPE, nonce, port: 51234, challenge }, 'autre-secret');
  const expired = jwt.sign({ scope: OVERLAY_LOGIN_SCOPE, nonce, port: 51234, challenge, exp: Math.floor(Date.now() / 1000) - 10 }, TEST_SECRET);
  const otherScope = jwt.sign({ scope: OVERLAY_MEMBER_SCOPE, nonce, port: 51234, challenge }, TEST_SECRET);

  for (const [badState, cookieNonce] of [[forged, nonce], [expired, nonce], [otherScope, nonce], [state, null], [state, 'autre-nonce'], ['n-importe-quoi', nonce]] as const) {
    assert.deepEqual(await h.auth.completeLogin({ code: 'code-a', state: badState, cookieNonce }), { kind: 'invalid' });
  }
  assert.equal(h.discord.exchanged.length, 0);
});

test('connexion complète : code échangé côté bot avec le redirect, jeton Discord révoqué, jeton membre émis', async () => {
  const h = authHarness();
  h.discord.user('code-a', 'a', 'Alpha');
  const token = await signIn(h, 'code-a');

  assert.deepEqual(h.discord.exchanged, [{ code: 'code-a', redirectUri: REDIRECT_URI }]);
  assert.deepEqual(h.discord.revoked, ['access-code-a']);
  const claims = jwt.verify(token, TEST_SECRET) as Record<string, unknown>;
  assert.equal(claims.scope, OVERLAY_MEMBER_SCOPE);
  assert.equal(claims.sub, 'a');
  assert.equal(claims.admin, undefined);
  assert.equal((claims.exp as number) - (claims.iat as number), 90 * 86400);
  assert.deepEqual(await h.auth.authenticate(token), { sessionId: h.sessions.sessions[0].sessionId, discordId: 'a', expiresAt: h.sessions.sessions[0].expiresAt });
  assert.ok(h.logs.every(line => !line.includes(token) && !line.includes('code-a')));
});

test('le ticket ne sert qu une fois, expire en 2 minutes et exige le bon vérificateur', async () => {
  const h = authHarness();
  h.discord.user('code-a', 'a', 'Alpha');
  const ticketFor = async (challenge: string) => {
    const { nonce, state } = started(h, challenge);
    const outcome = await h.auth.completeLogin({ code: 'code-a', state, cookieNonce: nonce });
    return outcome.kind === 'loopback' ? new URL(outcome.url).searchParams.get('ticket')! : '';
  };

  const first = pkcePair();
  const ticket = await ticketFor(first.challenge);
  assert.deepEqual(await h.auth.redeem({ ticket, verifier: pkcePair().verifier }), { ok: false });
  assert.deepEqual(await h.auth.redeem({ ticket, verifier: first.verifier }), { ok: false });

  const second = pkcePair();
  const reused = await ticketFor(second.challenge);
  assert.equal((await h.auth.redeem({ ticket: reused, verifier: second.verifier })).ok, true);
  assert.deepEqual(await h.auth.redeem({ ticket: reused, verifier: second.verifier }), { ok: false });

  const late = pkcePair();
  const lateTicket = await ticketFor(late.challenge);
  h.clock.now = new Date(h.clock.now.getTime() + 2 * 60_000);
  assert.deepEqual(await h.auth.redeem({ ticket: lateTicket, verifier: late.verifier }), { ok: false });
  assert.equal(h.sessions.sessions.length, 1);
});

test('refus sur Discord, échange raté ou non-membre : l overlay est prévenu, aucun ticket', async () => {
  const h = authHarness();
  h.discord.user('code-x', 'x', 'Extérieur', false);
  const { nonce, state } = started(h, pkcePair().challenge);
  const loopback = (url: string) => new URL(url).searchParams;

  const denied = await h.auth.completeLogin({ error: 'access_denied', state, cookieNonce: nonce });
  assert.ok(denied.kind === 'loopback' && denied.failure === 'denied' && loopback(denied.url).get('error') === 'denied');
  assert.ok(denied.kind === 'loopback' && denied.url.startsWith('http://127.0.0.1:51234/callback?'));
  const unknown = await h.auth.completeLogin({ code: 'inconnu', state, cookieNonce: nonce });
  assert.ok(unknown.kind === 'loopback' && unknown.failure === 'discord');
  const outsider = await h.auth.completeLogin({ code: 'code-x', state, cookieNonce: nonce });
  assert.ok(outsider.kind === 'loopback' && outsider.failure === 'not_member' && !loopback(outsider.url).has('ticket'));
});

test('jeton d un autre membre : une session ne vaut que pour le membre qui l a ouverte', async () => {
  const h = authHarness();
  h.discord.user('code-a', 'a', 'Alpha');
  h.discord.user('code-b', 'b', 'Bravo');
  await signIn(h, 'code-a');
  await signIn(h, 'code-b');
  const sessionOfA = h.sessions.sessions[0].sessionId;
  const stolen = jwt.sign({ scope: OVERLAY_MEMBER_SCOPE, sub: 'b', jti: sessionOfA }, TEST_SECRET);
  assert.equal(await h.auth.authenticate(stolen), null);
  const noSession = jwt.sign({ scope: OVERLAY_MEMBER_SCOPE, sub: 'a', jti: 'inexistante' }, TEST_SECRET);
  assert.equal(await h.auth.authenticate(noSession), null);
  const shared = jwt.sign({ scope: 'overlay:read' }, TEST_SECRET);
  assert.equal(await h.auth.authenticate(shared), null);
  const admin = jwt.sign({ admin: true }, TEST_SECRET);
  assert.equal(await h.auth.authenticate(admin), null);
});

test('révocation : déconnexion, révocation par le dashboard ou départ du serveur, effet immédiat malgré le cache', async () => {
  const h = authHarness();
  h.discord.user('code-a', 'a', 'Alpha');
  h.discord.user('code-b', 'b', 'Bravo');
  const first = await signIn(h, 'code-a');
  const second = await signIn(h, 'code-a');
  const other = await signIn(h, 'code-b');

  const identity = await h.auth.authenticate(first);
  assert.ok(identity);
  await h.auth.authenticate(first);
  assert.equal(h.sessions.finds, 1);

  await h.auth.logout(identity);
  assert.equal(await h.auth.authenticate(first), null);
  assert.ok(await h.auth.authenticate(second));

  assert.equal(await h.auth.revokeMember('a'), 1);
  assert.equal(await h.auth.authenticate(second), null);
  const otherIdentity = await h.auth.authenticate(other);
  assert.ok(otherIdentity);

  assert.equal(await h.auth.revokeSession(otherIdentity.sessionId), true);
  assert.equal(await h.auth.authenticate(other), null);
  assert.deepEqual(await h.auth.listSessions(), []);
});

test('session expirée : refusée même si le JWT est encore lisible', async () => {
  const h = authHarness();
  h.discord.user('code-a', 'a', 'Alpha');
  const token = await signIn(h, 'code-a');
  h.clock.now = new Date(h.clock.now.getTime() + 91 * 86_400_000);
  assert.equal(await h.auth.authenticate(token), null);
});

test('départ du serveur entre le callback et l échange : le ticket ne crée plus de session', async () => {
  const h = authHarness();
  h.discord.user('code-a', 'a', 'Alpha');
  const { verifier, challenge } = pkcePair();
  const { nonce, state } = started(h, challenge);
  const outcome = await h.auth.completeLogin({ code: 'code-a', state, cookieNonce: nonce });
  const ticket = outcome.kind === 'loopback' ? new URL(outcome.url).searchParams.get('ticket')! : '';

  await h.auth.revokeMember('a');
  assert.deepEqual(await h.auth.redeem({ ticket, verifier }), { ok: false });
  assert.equal(h.sessions.sessions.length, 0);
});

test('départ pendant l écriture de la session : la session créée est aussitôt révoquée', async () => {
  const h = authHarness();
  h.discord.user('code-a', 'a', 'Alpha');
  const { verifier, challenge } = pkcePair();
  const { nonce, state } = started(h, challenge);
  const outcome = await h.auth.completeLogin({ code: 'code-a', state, cookieNonce: nonce });
  const ticket = outcome.kind === 'loopback' ? new URL(outcome.url).searchParams.get('ticket')! : '';

  const create = h.sessions.create.bind(h.sessions);
  h.sessions.create = async session => {
    await create(session);
    await h.auth.revokeMember('a');
  };
  assert.deepEqual(await h.auth.redeem({ ticket, verifier }), { ok: false });
  assert.ok(h.sessions.sessions[0].revokedAt);
  assert.deepEqual(await h.auth.listSessions(), []);
});

test('une lecture concurrente d une révocation ne remet pas la session en cache', async () => {
  const h = authHarness();
  h.discord.user('code-a', 'a', 'Alpha');
  const token = await signIn(h, 'code-a');
  const sessionId = h.sessions.sessions[0].sessionId;

  const revoke = h.sessions.revoke.bind(h.sessions);
  let concurrent: Promise<unknown> = Promise.resolve();
  h.sessions.revoke = async (id, at) => {
    concurrent = h.auth.authenticate(token);
    await concurrent;
    return revoke(id, at);
  };
  assert.equal(await h.auth.revokeSession(sessionId), true);
  await concurrent;
  assert.equal(await h.auth.authenticate(token), null);

  const other = await signIn(h, 'code-a');
  const revokeMember = h.sessions.revokeMember.bind(h.sessions);
  h.sessions.revokeMember = async (id, at) => {
    await h.auth.authenticate(other);
    return revokeMember(id, at);
  };
  await h.auth.revokeMember('a');
  assert.equal(await h.auth.authenticate(other), null);
});

test('départ pendant la vérification d appartenance : aucun ticket émis', async () => {
  const h = authHarness();
  h.discord.user('code-a', 'a', 'Alpha');
  const { nonce, state } = started(h, pkcePair().challenge);
  const isMember = h.discord.isMember.bind(h.discord);
  h.discord.isMember = async id => {
    const member = await isMember(id);
    await h.auth.revokeMember(id);
    return member;
  };
  const outcome = await h.auth.completeLogin({ code: 'code-a', state, cookieNonce: nonce });
  assert.ok(outcome.kind === 'loopback' && outcome.failure === 'not_member' && !new URL(outcome.url).searchParams.has('ticket'));
});

test('départ sans événement (bot arrêté) : session révoquée à la vérification suivante, pas si Discord ne répond pas', async () => {
  const h = authHarness();
  h.discord.user('code-a', 'a', 'Alpha');
  h.discord.user('code-b', 'b', 'Bravo');
  const tokenA = await signIn(h, 'code-a');
  const tokenB = await signIn(h, 'code-b');
  assert.ok(await h.auth.authenticate(tokenA));

  h.discord.members.delete('a');
  h.discord.unreachable.add('b');
  h.clock.now = new Date(h.clock.now.getTime() + 61_000);

  assert.equal(await h.auth.authenticate(tokenA), null);
  assert.ok(h.sessions.sessions.filter(session => session.discordId === 'a').every(session => session.revokedAt));
  assert.ok(await h.auth.authenticate(tokenB));
});

test('isEnded : vrai dès le début d une révocation, faux de nouveau si l écriture en base échoue', async () => {
  const h = authHarness();
  const { token, sessionId } = await memberSession(h, 'a');
  const identity = (await h.auth.authenticate(token))!;
  assert.equal(h.auth.isEnded(identity), false);

  const revoke = h.sessions.revoke.bind(h.sessions);
  let fail!: (error: Error) => void;
  h.sessions.revoke = () => new Promise((_, reject) => (fail = reject));
  const pending = h.auth.revokeSession(sessionId);
  assert.equal(h.auth.isEnded(identity), true);
  assert.equal(await h.auth.authenticate(token), null);
  fail(new Error('mongo indisponible'));
  await assert.rejects(pending);
  h.sessions.revoke = revoke;
  assert.equal(h.auth.isEnded(identity), false);
  assert.ok(await h.auth.authenticate(token));

  await h.auth.revokeMember('a');
  assert.equal(h.auth.isEnded(identity), true);
});
