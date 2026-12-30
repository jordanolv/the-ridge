import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_REWARDS } from '../arena.rules';
import type { ArenaEditionView, ArenaLeaderboards, ArenaMatchView, ArenaSummary } from '../arena.types';
import { toEditionRecord } from '../legacy';
import { rocketLeague } from '../modules/rocket-league/rocket-league.module';
import { ARCHETYPES, DEFAULT_CAR } from '../modules/rocket-league/rocket-league.rules';
import { arenaHarness, kickoffLaunch, type KickoffLaunch } from '../testing/arena-fakes';
import { ArenaWeeklyLimitError } from './arena-lifecycle.service';
import { allMatchViews } from './arena-view';

const launchInput = (overrides: Partial<KickoffLaunch> = {}) => kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8, ...overrides });

const swissSection = (edition: ArenaEditionView) => edition.phases[0].sections[0];
const board = (leaderboards: ArenaLeaderboards, key: string) => leaderboards.boards.find(candidate => candidate.key === key)!.rows;

const member = (id: string) => ({ id, displayName: `Membre ${id}` });
const profileInput = { stats: ARCHETYPES[0].stats, car: DEFAULT_CAR };

async function registered(harness: ReturnType<typeof arenaHarness>, ids: string[]) {
  for (const id of ids) {
    await harness.player.saveProfile(member(id), profileInput);
    const result = await harness.player.register(member(id), 'join');
    assert.equal(result.ok, true);
  }
}

const allMatches = (summary: ArenaSummary): ArenaMatchView[] => allMatchViews(summary.edition!);

async function runToEnd(harness: ReturnType<typeof arenaHarness>) {
  for (let i = 0; i < 14; i++) await harness.lifecycle.forceNext();
}

async function runUntil(harness: ReturnType<typeof arenaHarness>, status: string) {
  for (let i = 0; i < 14 && (await harness.editions.active())?.status !== status; i++) await harness.lifecycle.forceNext();
}

test('création du joueur : le budget de points est vérifié côté serveur', async () => {
  const harness = arenaHarness();
  const cheat = await harness.player.saveProfile(member('1'), { stats: { shooting: 10, aerial: 10, demo: 10, defense: 10, speed: 10 }, car: DEFAULT_CAR });
  assert.equal(cheat.ok, false);
  const badColor = await harness.player.saveProfile(member('1'), { stats: ARCHETYPES[0].stats, car: { ...DEFAULT_CAR, primary: 'red' } });
  assert.equal(badColor.ok, false);
  const ok = await harness.player.saveProfile(member('1'), profileInput);
  assert.equal(ok.ok, true);
  assert.equal((await harness.profiles.get('1'))!.name, 'Membre 1');
});

test('inscription : joueur requis, tableau plafonné, désinscription possible avant la clôture', async () => {
  const harness = arenaHarness();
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
  const harness = arenaHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1']);
  await harness.player.saveProfile(member('1'), { stats: ARCHETYPES[3].stats, car: DEFAULT_CAR });
  assert.deepEqual((await harness.editions.active())!.registrations[0].profile.stats, ARCHETYPES[3].stats);
});

test('une seule édition à la fois ; l’annonce d’ouverture part au lancement', async () => {
  const harness = arenaHarness();
  await harness.lifecycle.launch(launchInput());
  await assert.rejects(harness.lifecycle.launch(launchInput()));
  assert.deepEqual(harness.announcer.calls.map(call => call.kind), ['open']);
});

test('le cron tire le Swiss à la clôture puis joue plusieurs passages par jour', async () => {
  const harness = arenaHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1', '2', '3']);

  assert.deepEqual(await harness.lifecycle.tick(), []);
  harness.setNow(new Date('2026-12-26T19:00:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), ['draw']);
  const drawn = (await harness.editions.active())!;
  assert.equal(drawn.status, 'running');
  assert.equal(drawn.entrants.length, 8);
  assert.equal(drawn.rounds.length, 10);
  assert.deepEqual(
    drawn.rounds.slice(0, 3).map(round => round.resolvesAt.toISOString()),
    ['2026-12-27T17:00:00.000Z', '2026-12-27T20:00:00.000Z', '2026-12-28T17:00:00.000Z'],
  );
  assert.equal(drawn.rounds[9].resolvesAt.toISOString(), '2026-12-31T20:00:00.000Z');

  harness.setNow(new Date('2026-12-27T17:00:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), ['round']);
  assert.deepEqual(await harness.lifecycle.tick(), []);

  harness.setNow(new Date('2027-01-01T08:00:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), Array(9).fill('round'));
  const late = (await harness.editions.active())!;
  assert.equal(late.status, 'awards');
  assert.equal(late.awardsAt!.toISOString(), '2027-01-02T08:00:00.000Z');

  harness.setNow(new Date('2027-01-01T20:00:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), []);
  harness.setNow(new Date('2027-01-02T08:00:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), ['awards']);
  assert.equal(await harness.editions.active(), null);
  assert.deepEqual(
    harness.announcer.calls.map(call => call.kind),
    ['open', 'draw', ...Array(10).fill('round'), 'awards'],
  );
});

test('sans inscrit, l’édition est annulée à la clôture', async () => {
  const harness = arenaHarness();
  await harness.lifecycle.launch(launchInput());
  harness.setNow(new Date('2026-12-27T00:00:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), ['cancelled']);
  assert.equal(harness.editions.editions[0].status, 'cancelled');
});

test('récompenses : seuls les humains du podium sont payés, une seule fois, avec un reçu stable', async () => {
  const harness = arenaHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1', '2', '3', '4', '5', '6', '7', '8']);
  await runUntil(harness, 'awards');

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
  const harness = arenaHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1']);
  await runToEnd(harness);
  assert.ok(harness.prizes.awards.every(award => award.userId === '1'));
  assert.ok(harness.prizes.awards.length <= 1);
});

test('anti-spoiler : un match joué cache score, vainqueur et appariements suivants tant qu’il n’est pas vu', async () => {
  const harness = arenaHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1', '2']);
  await harness.lifecycle.forceNext();
  await harness.lifecycle.forceNext();

  const hidden = await harness.player.summary(member('1'));
  assert.equal(hidden.me.antiSpoiler, true);
  const [firstRound, secondRound] = swissSection(hidden.edition!).rounds;
  assert.ok(firstRound.matches.every(match => match.state === 'unseen' && match.winner === undefined && match.games === undefined && match.watchable));
  assert.equal(secondRound.matches.length, 0);
  assert.equal(secondRound.concealed, true);
  assert.ok(swissSection(hidden.edition!).standings!.every(standing => standing.wins === 0 && standing.losses === 0 && standing.behind));
  assert.equal(board(hidden.leaderboards!, 'goals').length, 0);

  const target = firstRound.matches[0];
  await harness.player.reveal('1', { matchId: target.id });
  const partly = await harness.player.summary(member('1'));
  const revealed = allMatches(partly).find(match => match.id === target.id)!;
  assert.equal(revealed.state, 'revealed');
  assert.ok(revealed.winner && revealed.wins && revealed.games!.length >= 2);
  const nextRound = swissSection(partly.edition!).rounds[1].matches;
  assert.equal(nextRound.length, 2);
  assert.ok(nextRound.every(match => [match.a, match.b].filter(slot => slot.kind === 'entrant').length === 1 && match.pool === undefined && !match.watchable));
  assert.equal(swissSection(partly.edition!).standings!.filter(standing => standing.wins + standing.losses === 1).length, 2);
  assert.ok(board(partly.leaderboards!, 'goals').length > 0);

  const other = await harness.player.summary(member('2'));
  assert.equal(allMatches(other).find(match => match.id === target.id)!.state, 'unseen');
});

test('anti-spoiler désactivé : tout est visible, le classement compte tous les matchs', async () => {
  const harness = arenaHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1']);
  await runToEnd(harness);
  await harness.player.setAntiSpoiler('1', false);
  const summary = await harness.player.summary(member('1'));
  assert.ok(allMatches(summary).every(match => match.state === 'revealed' || (match.id === 'gf-reset' && match.state === 'skipped')));
  assert.equal(summary.leaderboards!.scope, 'all');
  assert.ok(summary.leaderboards!.podium.champion);
  assert.ok(summary.leaderboards!.podium.third && summary.leaderboards!.podium.fourth);
  assert.equal(summary.hallOfFame.length, 1);
  assert.equal(summary.hallOfFame[0].hidden, false);
});

test('Hall of Fame : le champion reste caché tant que la finale n’est pas vue', async () => {
  const harness = arenaHarness();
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
  const harness = arenaHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1', '2']);
  await harness.lifecycle.forceNext();
  await harness.lifecycle.forceNext();
  const first = await harness.player.matchDetail('1', 's0m0');
  const second = await harness.player.matchDetail('2', 's0m0');
  assert.ok(first.ok && second.ok);
  assert.deepEqual(first.data.games, second.data.games);
  assert.deepEqual(first.data.games.map(game => game.score), first.data.match.games!.map(game => game.score));
  assert.equal(first.data.title, 'Swiss · tour 1');
  const pending = await harness.player.matchDetail('1', 'u0m0');
  assert.equal(pending.ok === false && pending.reason, 'not-played');
});

test('une seule édition récompensée par semaine ; une édition annulée ou sans récompense ne compte pas', async () => {
  const harness = arenaHarness();
  await harness.lifecycle.launch(launchInput());
  await harness.lifecycle.cancel();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1']);
  await runToEnd(harness);

  await assert.rejects(harness.lifecycle.launch(launchInput({ startsAt: '2026-12-28T19:00:00.000Z' })), ArenaWeeklyLimitError);
  const free = await harness.lifecycle.launch(launchInput({ startsAt: '2026-12-28T19:00:00.000Z', rewards: { champion: 0, finalist: 0, semifinalist: 0 } }));
  assert.equal(free.number, 3);
  await harness.lifecycle.cancel();

  harness.setNow(new Date('2026-12-31T10:00:00Z'));
  assert.equal((await harness.lifecycle.launch(launchInput({ startsAt: '2027-01-02T19:00:00.000Z' }))).number, 4);
});

test('la récurrence relance 7 jours après le lancement précédent, même annulé, seulement si elle est activée', async () => {
  const harness = arenaHarness();
  harness.settings.settings.recurrence = { enabled: true, registrationDays: 2 };
  await harness.lifecycle.launch(launchInput());
  harness.setNow(new Date('2026-12-27T00:00:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), ['cancelled']);
  harness.setNow(new Date('2026-12-31T09:59:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), []);

  harness.setNow(new Date('2026-12-31T10:00:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), ['recurrence']);
  const next = (await harness.editions.active())!;
  assert.equal(next.number, 2);
  assert.equal(next.status, 'registration');
  assert.equal(next.startsAt.toISOString(), '2027-01-02T17:00:00.000Z');

  await harness.lifecycle.cancel();
  harness.settings.settings.recurrence = { enabled: false, registrationDays: 2 };
  harness.setNow(new Date('2027-01-08T10:00:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), []);
});

test('quand la récurrence relance, l’édition terminée reste consultable', async () => {
  const harness = arenaHarness();
  harness.settings.settings.recurrence = { enabled: true, registrationDays: 2 };
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1']);
  await runToEnd(harness);
  const finished = harness.editions.editions[0];
  harness.setNow(new Date('2026-12-31T10:00:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), ['recurrence']);

  const summary = await harness.player.summary(member('1'));
  assert.equal(summary.edition!.status, 'registration');
  assert.equal(summary.board!.id, finished.id);
  assert.ok(summary.leaderboards);
  assert.equal((await harness.player.reveal('1', 'all', finished.id)).ok, true);
  const final = await harness.player.matchDetail('1', 'gf', finished.id);
  assert.equal(final.ok, true);
});

test('aperçu Accueil : compte les matchs non vus', async () => {
  const harness = arenaHarness();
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
  const harness = arenaHarness();
  await harness.lifecycle.launch(launchInput());
  await harness.lifecycle.cancel();
  assert.equal(await harness.editions.active(), null);
  assert.deepEqual(harness.announcer.calls.map(call => call.kind), ['open', 'cancelled']);
});

test('anti-spoiler : un match dont les pilotes n’ont pas été vus au tour précédent reste fermé, même par l’API', async () => {
  const harness = arenaHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1', '2', '3']);
  for (let i = 0; i < 3; i++) await harness.lifecycle.forceNext();

  const blocked = await harness.player.matchDetail('1', 's1m0');
  assert.equal(blocked.ok, false);
  assert.equal('reason' in blocked && blocked.reason, 'hidden');
  const forced = await harness.player.reveal('1', { matchId: 's1m0' });
  assert.equal('reason' in forced && forced.reason, 'hidden');

  const feeders = (await harness.editions.active())!.matches.find(match => match.id === 's1m0')!.from.map(source => source!.match);
  for (const matchId of feeders) assert.equal((await harness.player.reveal('1', { matchId })).ok, true);
  assert.equal((await harness.player.matchDetail('1', 's1m0')).ok, true);
});

test('double élimination : le reset de grande finale reste masqué tant que la grande finale n’est pas vue', async () => {
  const outcomes = new Set<string>();
  for (let attempt = 0; attempt < 16 && outcomes.size < 2; attempt++) {
    const harness = arenaHarness();
    for (let skip = 0; skip < attempt; skip++) await harness.lifecycle.launch(launchInput({ rewards: { champion: 0, finalist: 0, semifinalist: 0 } })).then(() => harness.lifecycle.cancel());
    await harness.lifecycle.launch(launchInput({ rewards: { champion: 0, finalist: 0, semifinalist: 0 } }));
    await registered(harness, ['1']);
    await runUntil(harness, 'awards');
    const edition = (await harness.editions.active())!;
    const reset = edition.matches.find(match => match.id === 'gf-reset')!;
    const summary = await harness.player.summary(member('1'));
    const resetView = allMatches(summary).find(match => match.id === 'gf-reset')!;
    assert.equal(resetView.state, 'scheduled');
    assert.ok(resetView.a.kind === 'hidden' && resetView.b.kind === 'hidden');
    assert.equal(summary.leaderboards!.podium.champion, null);

    await harness.player.reveal('1', 'all');
    const after = allMatches(await harness.player.summary(member('1'))).find(match => match.id === 'gf-reset')!;
    assert.equal(after.state, reset.skipped ? 'skipped' : 'revealed');
    outcomes.add(after.state);
  }
  assert.deepEqual(outcomes, new Set(['skipped', 'revealed']));
});

test('anti-spoiler réactivé : tout est remasqué depuis le début de l’édition, matchs déjà vus et finales passées compris', async () => {
  const harness = arenaHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1', '2']);
  await harness.lifecycle.forceNext();
  await harness.lifecycle.forceNext();
  const target = allMatches(await harness.player.summary(member('1'))).find(match => match.state === 'unseen' && match.watchable)!;
  assert.equal((await harness.player.reveal('1', { matchId: target.id })).ok, true);
  await harness.player.setAntiSpoiler('1', false);
  await harness.player.setAntiSpoiler('1', true);
  const summary = await harness.player.summary(member('1'));
  const played = allMatches(summary).filter(match => match.state !== 'scheduled' && !match.bye);
  assert.ok(played.length > 0);
  assert.ok(played.every(match => match.state === 'unseen' && match.wins === undefined && match.winner === undefined));
  assert.ok(swissSection(summary.edition!).standings!.every(standing => standing.wins === 0 && standing.losses === 0));
});

test('remasquer l’édition : les résultats révélés redeviennent cachés, l’anti-spoiler reste actif', async () => {
  const harness = arenaHarness();
  await harness.lifecycle.launch(launchInput());
  await registered(harness, ['1', '2']);
  await harness.lifecycle.forceNext();
  await harness.lifecycle.forceNext();
  assert.equal((await harness.player.reveal('1', 'all')).ok, true);
  assert.ok(allMatches(await harness.player.summary(member('1'))).some(match => match.state === 'revealed'));
  const result = await harness.player.conceal('1');
  assert.ok(result.ok && result.data.concealed > 0);
  const summary = await harness.player.summary(member('1'));
  assert.equal(summary.me.antiSpoiler, true);
  assert.ok(allMatches(summary).every(match => match.state !== 'revealed'));
  assert.equal(summary.leaderboards!.boards.every(leaderboard => leaderboard.rows.length === 0), true);
});

test('inscriptions en rafale : aucune erreur, le tableau ne déborde pas', async () => {
  const harness = arenaHarness();
  await harness.lifecycle.launch(launchInput());
  const ids = Array.from({ length: 20 }, (_, index) => String(index + 1));
  for (const id of ids) await harness.player.saveProfile(member(id), profileInput);
  const results = await Promise.all(ids.map(id => harness.player.register(member(id), 'join')));
  assert.equal(results.filter(result => result.ok).length, 8);
  assert.ok(results.every(result => result.ok || ('reason' in result && result.reason === 'full')));
  assert.equal((await harness.editions.active())!.registrations.length, 8);

  await harness.player.saveProfile(member('1'), { stats: ARCHETYPES[1].stats, car: DEFAULT_CAR });
  const entry = (await harness.editions.active())!.registrations.find(entrant => entrant.id === '1')!;
  assert.deepEqual(entry.profile.stats, ARCHETYPES[1].stats);
});

test('une édition d’avant le Swiss encore en inscription se tire en élimination directe à sa taille', async () => {
  const harness = arenaHarness();
  const legacy = toEditionRecord(
    {
      _id: 'legacy-1',
      number: 1,
      status: 'registration',
      startsAt: '2026-12-26T19:00:00.000Z',
      format: 'single',
      roundHour: 20,
      bracketSize: 32,
      config: { bracketSize: 32 },
      rewards: DEFAULT_REWARDS,
      registrations: Array.from({ length: 20 }, (_, index) => ({ id: String(index + 1), name: `Membre ${index + 1}`, isBot: false, stats: ARCHETYPES[0].stats, car: DEFAULT_CAR })),
      createdAt: '2026-12-20T10:00:00.000Z',
      engineVersion: 1,
    },
    rocketLeague,
  );
  harness.editions.editions.push(legacy);
  assert.equal(legacy.size, 32);
  assert.deepEqual(legacy.matchHours, [20]);
  assert.equal(legacy.settings.gameSeconds, 300);

  harness.setNow(new Date('2026-12-26T19:00:00Z'));
  assert.deepEqual(await harness.lifecycle.tick(), ['draw']);
  const drawn = (await harness.editions.active())!;
  assert.deepEqual(drawn.format.phases.map(phase => phase.kind), ['single-elimination']);
  assert.equal(drawn.entrants.length, 32);
  assert.equal(drawn.rounds.length, 5);

  const summary = await harness.player.summary(member('1'));
  assert.equal(summary.edition!.phases.length, 1);
  assert.deepEqual(
    summary.edition!.phases[0].sections[0].rounds.map(round => round.name),
    ['Seizièmes de finale', 'Huitièmes de finale', 'Quarts de finale', 'Demi-finales', 'Finale'],
  );

  await runToEnd(harness);
  assert.equal(harness.editions.editions[0].status, 'finished');
  assert.ok(harness.prizes.awards.some(award => award.placement === 'champion'));
});
