import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHETYPES, DEFAULT_CAR, DEFAULT_REWARDS } from '../kickoff.rules';
import type { KickoffLaunchInput, KickoffMatchView, KickoffSummary } from '../kickoff.types';
import { kickoffHarness } from '../testing/kickoff-fakes';

const launchInput = (overrides: Partial<KickoffLaunchInput> = {}): KickoffLaunchInput => ({
  startsAt: '2026-12-26T19:00:00.000Z',
  bracketSize: 8,
  roundHour: 21,
  rewards: DEFAULT_REWARDS,
  ...overrides,
});

const member = (id: string) => ({ id, displayName: `Membre ${id}` });
const profileInput = { stats: ARCHETYPES[0].stats, car: DEFAULT_CAR };

async function registered(harness: ReturnType<typeof kickoffHarness>, ids: string[]) {
  for (const id of ids) {
    await harness.player.saveProfile(member(id), profileInput);
    const result = await harness.player.register(member(id), 'join');
    assert.equal(result.ok, true);
  }
}

const allMatches = (summary: KickoffSummary): KickoffMatchView[] => summary.edition!.rounds.flatMap(round => round.matches);

async function runToEnd(harness: ReturnType<typeof kickoffHarness>) {
  for (let i = 0; i < 5; i++) await harness.lifecycle.forceNext();
}

test('création du joueur : le budget de points est vérifié côté serveur', async () => {
  const harness = kickoffHarness();
  const cheat = await harness.player.saveProfile(member('1'), { stats: { shooting: 10, aerial: 10, demo: 10, defense: 10, speed: 10 }, car: DEFAULT_CAR });
  assert.equal(cheat.ok, false);
  const badColor = await harness.player.saveProfile(member('1'), { stats: ARCHETYPES[0].stats, car: { ...DEFAULT_CAR, primary: 'red' } });
  assert.equal(badColor.ok, false);
  const ok = await harness.player.saveProfile(member('1'), profileInput);
  assert.equal(ok.ok, true);
  assert.equal((await harness.players.get('1'))!.name, 'Membre 1');
});

test('inscription : joueur requis, tableau plafonné, désinscription possible avant la clôture', async () => {
  const harness = kickoffHarness();
  assert.deepEqual((await harness.player.register(member('1'), 'join')).ok, false);
  await harness.lifecycle.launch(launchInput());
  const noProfile = await harness.player.register(member('1'), 'join');
  assert.equal(noProfile.ok === false && noProfile.reason, 'no-profile');

  await registered(harness, ['1', '2', '3', '4', '5', '6', '7', '8']);
  await harness.player.saveProfile(member('9'), profileInput);
  const full = await harness.player.register(member('9'), 'join');
  assert.equal(full.ok === false && full.reason, 'full');

  const leave = await harness.player.register(member('8'), 'leave');
  assert.equal(leave.ok, true);
  assert.equal((await harness.player.register(member('9'), 'join')).ok, true);
  assert.equal((await harness.editions.active())!.registrations.length, 8);
});

test('modifier son joueur pendant les inscriptions met à jour sa fiche dans le tableau', async () => {
  const harness = kickoffHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1']);
  await harness.player.saveProfile(member('1'), { stats: ARCHETYPES[3].stats, car: DEFAULT_CAR });
  assert.deepEqual((await harness.editions.active())!.registrations[0].stats, ARCHETYPES[3].stats);
});

test('une seule édition à la fois ; l’annonce d’ouverture part au lancement', async () => {
  const harness = kickoffHarness();
  await harness.lifecycle.launch(launchInput());
  await assert.rejects(harness.lifecycle.launch(launchInput()));
  assert.deepEqual(harness.announcer.calls.map(call => call.kind), ['open']);
});

test('le cron tire le tableau à la clôture puis joue un tour par jour', async () => {
  const harness = kickoffHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1', '2', '3']);

  assert.deepEqual(await harness.lifecycle.tick(), []);
  harness.setNow(new Date('2026-12-26T19:00:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), ['draw']);
  const drawn = (await harness.editions.active())!;
  assert.equal(drawn.status, 'running');
  assert.equal(drawn.entrants.length, 8);
  assert.deepEqual(drawn.rounds.map(round => round.resolvesAt.toISOString()), ['2026-12-27T20:00:00.000Z', '2026-12-28T20:00:00.000Z', '2026-12-29T20:00:00.000Z']);

  harness.setNow(new Date('2026-12-27T20:00:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), ['round']);
  assert.deepEqual(await harness.lifecycle.tick(), []);

  harness.setNow(new Date('2026-12-30T08:00:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), ['round', 'round']);
  assert.equal((await harness.editions.active())!.status, 'awards');

  harness.setNow(new Date('2026-12-30T20:00:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), ['awards']);
  assert.equal(await harness.editions.active(), null);
  assert.deepEqual(harness.announcer.calls.map(call => call.kind), ['open', 'draw', 'round', 'round', 'round', 'awards']);
});

test('sans inscrit, l’édition est annulée à la clôture', async () => {
  const harness = kickoffHarness();
  await harness.lifecycle.launch(launchInput());
  harness.setNow(new Date('2026-12-27T00:00:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), ['cancelled']);
  assert.equal(harness.editions.editions[0].status, 'cancelled');
});

test('récompenses : seuls les humains du podium sont payés, une seule fois, avec un reçu stable', async () => {
  const harness = kickoffHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1', '2', '3', '4', '5', '6', '7', '8']);
  for (let i = 0; i < 4; i++) await harness.lifecycle.forceNext();

  harness.prizes.failNext = true;
  await assert.rejects(harness.lifecycle.forceNext());
  assert.equal((await harness.editions.active())!.status, 'awards');

  await harness.lifecycle.forceNext();
  const byPlacement = (placement: string) => harness.prizes.awards.filter(award => award.placement === placement);
  assert.equal(byPlacement('champion').length, 1);
  assert.equal(byPlacement('finalist').length, 1);
  assert.equal(byPlacement('semifinalist').length, 2);
  assert.equal(byPlacement('champion')[0].money, DEFAULT_REWARDS.champion);
  assert.match(byPlacement('champion')[0].receipt, /^kickoff:edition-1:champion:\d$/);
  assert.equal(harness.editions.editions[0].status, 'finished');
});

test('les bots ne touchent rien', async () => {
  const harness = kickoffHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1']);
  await runToEnd(harness);
  assert.ok(harness.prizes.awards.every(award => award.userId === '1'));
  assert.ok(harness.prizes.awards.length <= 1);
});

test('anti-spoiler : un match joué cache score, vainqueur et qualifié tant qu’il n’est pas vu', async () => {
  const harness = kickoffHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1', '2']);
  await harness.lifecycle.forceNext();
  await harness.lifecycle.forceNext();

  const hidden = await harness.player.summary(member('1'));
  assert.equal(hidden.me.antiSpoiler, true);
  const firstRound = hidden.edition!.rounds[0].matches;
  assert.ok(firstRound.every(match => match.state === 'unseen' && match.winner === undefined && match.games === undefined && match.watchable));
  assert.ok(hidden.edition!.rounds[1].matches.every(match => match.a.kind === 'hidden' && match.b.kind === 'hidden' && !match.watchable));
  assert.equal(hidden.leaderboards!.scorers.length, 0);

  const target = firstRound[0];
  await harness.player.reveal('1', { matchId: target.id });
  const partly = await harness.player.summary(member('1'));
  const revealed = allMatches(partly).find(match => match.id === target.id)!;
  assert.equal(revealed.state, 'revealed');
  assert.ok(revealed.winner && revealed.wins && revealed.games!.length >= 2);
  assert.equal(partly.edition!.rounds[1].matches[0].a.kind, 'entrant');
  assert.equal(partly.edition!.rounds[1].matches[0].b.kind, 'hidden');
  assert.ok(partly.leaderboards!.scorers.length > 0);

  const other = await harness.player.summary(member('2'));
  assert.equal(allMatches(other).find(match => match.id === target.id)!.state, 'unseen');
});

test('anti-spoiler désactivé : tout est visible, le classement compte tous les matchs', async () => {
  const harness = kickoffHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1']);
  await runToEnd(harness);
  await harness.player.setAntiSpoiler('1', false);
  const summary = await harness.player.summary(member('1'));
  assert.ok(allMatches(summary).every(match => match.state === 'revealed'));
  assert.equal(summary.leaderboards!.scope, 'all');
  assert.ok(summary.leaderboards!.podium.champion);
  assert.equal(summary.leaderboards!.podium.semifinalists.length, 2);
  assert.equal(summary.hallOfFame.length, 1);
  assert.equal(summary.hallOfFame[0].hidden, false);
});

test('Hall of Fame : le champion reste caché tant que la finale n’est pas vue', async () => {
  const harness = kickoffHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1']);
  await runToEnd(harness);
  const summary = await harness.player.summary(member('1'));
  assert.equal(summary.hallOfFame[0].hidden, true);
  assert.equal(summary.hallOfFame[0].champion, null);
  await harness.player.revealFinal('1', summary.hallOfFame[0].editionId);
  const after = await harness.player.summary(member('1'));
  assert.ok(after.hallOfFame[0].champion);
});

test('le replay d’un match est le même pour tous et correspond au score du tableau', async () => {
  const harness = kickoffHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1', '2']);
  await harness.lifecycle.forceNext();
  await harness.lifecycle.forceNext();
  const first = await harness.player.matchDetail('1', 'r0m0');
  const second = await harness.player.matchDetail('2', 'r0m0');
  assert.ok(first.ok && second.ok);
  assert.deepEqual(first.data.games, second.data.games);
  assert.deepEqual(first.data.games.map(game => game.score), first.data.match.games!.map(game => game.score));
  const pending = await harness.player.matchDetail('1', 'r1m0');
  assert.equal(pending.ok === false && pending.reason, 'not-played');
});

test('la récurrence relance une édition après la remise des prix, seulement si elle est activée', async () => {
  const harness = kickoffHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1']);
  await runToEnd(harness);
  assert.equal(await harness.editions.active(), null);

  harness.settings.settings.recurrence = { enabled: true, registrationDays: 2 };
  await harness.lifecycle.launch(launchInput({ startsAt: '2026-12-26T19:00:00.000Z' }));
  await registered(harness, ['1']);
  await runToEnd(harness);
  const next = (await harness.editions.active())!;
  assert.equal(next.status, 'registration');
  assert.equal(next.number, 3);
});

test('aperçu Accueil : compte les matchs non vus', async () => {
  const harness = kickoffHarness();
  assert.equal(await harness.player.spotlight('1'), null);
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1']);
  const open = (await harness.player.spotlight('1'))!;
  assert.equal(open.status, 'registration');
  assert.equal(open.registered, true);
  await harness.lifecycle.forceNext();
  await harness.lifecycle.forceNext();
  assert.equal((await harness.player.spotlight('1'))!.unseenMatches, 4);
});

test('annuler une édition la ferme et l’annonce', async () => {
  const harness = kickoffHarness();
  await harness.lifecycle.launch(launchInput());
  await harness.lifecycle.cancel();
  assert.equal(await harness.editions.active(), null);
  assert.deepEqual(harness.announcer.calls.map(call => call.kind), ['open', 'cancelled']);
});
