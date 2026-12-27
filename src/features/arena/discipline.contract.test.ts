import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_REWARDS } from './arena.rules';
import { FORMAT_PRESETS, TIEBREAK_LABELS, validateFormat } from './formats/format.rules';
import { planFormat, rankedPhase } from './formats/phases';
import { rocketLeague } from './modules/rocket-league/rocket-league.module';
import { runToEnd } from './stepwise';
import { combinedLedger, disciplineHarness, kickoffLaunch, MemoryEditionStore, type HarnessOptions } from './testing/arena-fakes';
import { duelDiscipline, type DuelProfile, type DuelSettings } from './testing/duel.module';
import { ArenaWeeklyLimitError } from './services/arena-lifecycle.service';
import type { ArenaMatch } from './formats/format.types';
import { allMatchViews } from './services/arena-view';

const member = (id: string) => ({ id, displayName: `Membre ${id}` });
const duel = (options: Partial<HarnessOptions<DuelProfile, DuelSettings>> = {}) => disciplineHarness({ discipline: duelDiscipline, ...options });

test('contrat : simulateMatch est déterministe et respecte le BO demandé', () => {
  const a = { id: 'a', name: 'A', isBot: false, profile: { power: 7 } };
  const b = { id: 'b', name: 'B', isBot: true, profile: { power: 4 } };
  const context = { bestOf: 5, version: 1, settings: { throws: 3 as const } };
  const first = runToEnd(duelDiscipline.simulateMatch(42, [a, b], context));
  assert.deepEqual(runToEnd(duelDiscipline.simulateMatch(42, [a, b], context)), first);
  assert.equal(Math.max(...first.wins), 3);
  assert.equal(first.games.length, first.wins[0] + first.wins[1]);
  assert.equal(first.winner, first.wins[0] > first.wins[1] ? 'a' : 'b');
});

for (const preset of FORMAT_PRESETS) {
  for (const size of [5, 6, 8, 12, 16]) {
    if (!validateFormat(preset.format, size).ok) continue;
    test(`un module quelconque joue « ${preset.label} » à ${size} jusqu’au podium`, async () => {
      const harness = duel();
      await harness.lifecycle.launch({ ...harness.settings.settings.defaults, startsAt: '2026-12-26T19:00:00.000Z', size, format: preset.format });
      for (const id of ['1', '2', '3']) {
        assert.equal((await harness.player.saveProfile(member(id), { power: 3 + Number(id) })).ok, true);
        assert.equal((await harness.player.register(member(id), 'join')).ok, true);
      }
      for (let i = 0; i < 60 && (await harness.editions.latest())!.status !== 'finished'; i++) await harness.lifecycle.forceNext();
      const edition = (await harness.editions.latest())!;
      assert.equal(edition.status, 'finished');
      assert.equal(edition.entrants.length, size);
      assert.ok(edition.entrants.filter(entrant => entrant.isBot).every(entrant => entrant.profile.power >= 1 && entrant.profile.power <= 10));
      await harness.player.setAntiSpoiler('1', false);
      const summary = await harness.player.summary(member('1'));
      assert.equal(summary.discipline.id, 'duel');
      const views = allMatchViews(summary.board!);
      assert.ok(views.length > 0 && views.every(match => match.state === 'revealed' || match.state === 'skipped' || match.bye));
      assert.ok(summary.leaderboards!.podium.champion);
      assert.deepEqual(
        summary.leaderboards!.boards.map(board => board.key),
        ['hits'],
      );
      const played = edition.matches.find(match => match.winner && !match.bye)!;
      const detail = await harness.player.matchDetail('1', played.id, edition.id);
      assert.ok(detail.ok && detail.data.games.length === played.games.length);
    });
  }
}

test('la limite d’une édition récompensée par semaine vaut pour toute l’Arène', async () => {
  const stores: MemoryEditionStore[] = [];
  const shared = (own: MemoryEditionStore) => {
    stores.push(own);
    return combinedLedger(stores);
  };
  const rl = disciplineHarness({ discipline: rocketLeague, idPrefix: 'rl', launches: own => shared(own as MemoryEditionStore) });
  const other = duel({ idPrefix: 'duel', launches: own => shared(own as MemoryEditionStore) });
  await rl.lifecycle.launch(kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8 }));
  await assert.rejects(other.lifecycle.launch({ ...other.settings.settings.defaults, startsAt: '2026-12-26T19:00:00.000Z' }), ArenaWeeklyLimitError);
  const free = await other.lifecycle.launch({ ...other.settings.settings.defaults, startsAt: '2026-12-26T19:00:00.000Z', rewards: NO_REWARDS });
  assert.equal(free.number, 1);
  assert.equal(free.discipline, 'duel');
});

test('la récurrence attend sans erreur que la semaine récompensée prise par une autre discipline se libère', async () => {
  const stores: MemoryEditionStore[] = [];
  const shared = (own: MemoryEditionStore) => {
    stores.push(own);
    return combinedLedger(stores);
  };
  const rl = disciplineHarness({ discipline: rocketLeague, idPrefix: 'rl', launches: own => shared(own as MemoryEditionStore) });
  const other = duel({ idPrefix: 'duel', launches: own => shared(own as MemoryEditionStore) });
  rl.settings.settings.recurrence = { enabled: true, registrationDays: 2 };
  await rl.lifecycle.launch(kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8 }));
  rl.setNow(new Date('2026-12-27T00:00:00Z'));
  assert.deepEqual(await rl.lifecycle.tick(), ['cancelled']);
  other.setNow(new Date('2026-12-28T10:00:00Z'));
  await other.lifecycle.launch({ ...other.settings.settings.defaults, startsAt: '2026-12-30T19:00:00.000Z' });

  rl.setNow(new Date('2026-12-31T10:00:00Z'));
  assert.deepEqual(await rl.lifecycle.tick(), []);
  assert.deepEqual(rl.errors, []);
  rl.setNow(new Date('2027-01-04T10:00:00Z'));
  assert.deepEqual(await rl.lifecycle.tick(), ['recurrence']);
  assert.equal((await rl.editions.active())!.number, 2);
});

test('une édition active par discipline : deux disciplines tournent en même temps', async () => {
  const rl = disciplineHarness({ discipline: rocketLeague });
  const other = duel();
  await rl.lifecycle.launch(kickoffLaunch({ startsAt: '2026-12-26T19:00:00.000Z', bracketSize: 8 }));
  await other.lifecycle.launch({ ...other.settings.settings.defaults, startsAt: '2026-12-26T19:00:00.000Z', rewards: NO_REWARDS });
  assert.equal((await rl.editions.active())!.discipline, 'rocket-league');
  assert.equal((await other.editions.active())!.discipline, 'duel');
});

test('contrat : réglages et profils passent par la validation du module', () => {
  assert.equal(duelDiscipline.parseSettings({ throws: 4 }), null);
  assert.deepEqual(duelDiscipline.readSettings(undefined), { throws: 3 });
  assert.equal(duelDiscipline.parseProfile({ power: 11 }), null);
  assert.deepEqual(duelDiscipline.readProfile({ power: 'x' }), { power: 5 });
  assert.equal(rocketLeague.parseSettings({ gameSeconds: 200 }), null);
  assert.deepEqual(rocketLeague.readSettings({}), { gameSeconds: 300 });
});

test('anti-spoiler : le classement d’une phase reste caché tant que la précédente n’a pas été regardée', async () => {
  const harness = duel();
  const format = { phases: [{ kind: 'groups' as const, groups: 2, qualifiersPerGroup: 2, legs: 1 as const, bestOf: 1 as const }, { kind: 'league' as const, legs: 1 as const, qualifiers: 2, bestOf: 1 as const }], tiebreaks: [] };
  await harness.lifecycle.launch({ ...harness.settings.settings.defaults, startsAt: '2026-12-26T19:00:00.000Z', size: 8, format, rewards: NO_REWARDS });
  assert.equal((await harness.player.saveProfile(member('1'), { power: 5 })).ok, true);
  assert.equal((await harness.player.register(member('1'), 'join')).ok, true);
  for (let i = 0; i < 20 && !(await harness.editions.latest())!.matches.some(match => match.phase === 1); i++) await harness.lifecycle.forceNext();

  const league = async () => (await harness.player.summary(member('1'))).edition!.phases[1].sections[0];
  assert.equal((await league()).standings, null, 'les qualifiés des groupes ne sont pas dévoilés');
  const named = (section: Awaited<ReturnType<typeof league>>) => section.rounds.flatMap(round => round.matches).filter(match => match.a.kind === 'entrant' || match.b.kind === 'entrant');
  assert.deepEqual(named(await league()), [], 'aucune journée de la ligue ne nomme un qualifié');
  assert.ok((await harness.player.summary(member('1'))).edition!.phases[0].sections.every(section => section.standings !== null));

  const edition = (await harness.editions.latest())!;
  for (const match of edition.matches.filter(candidate => candidate.phase === 0 && candidate.winner && !candidate.bye)) {
    assert.equal((await harness.player.reveal('1', { matchId: match.id }, edition.id)).ok, true);
  }
  assert.equal((await league()).standings?.length, 4, 'groupes regardés : la ligue montre ses qualifiés');
  const rounds = (await league()).rounds;
  assert.ok(rounds.length > 1 && rounds.every(round => round.matches.length > 0 && round.matches.every(match => match.a.kind === 'entrant' && match.b.kind === 'entrant')));
});

test('anti-spoiler : un tableau final ne nomme aucun qualifié des groupes tant que les groupes ne sont pas tous vus', async () => {
  const harness = duel();
  const format = { phases: [{ kind: 'groups' as const, groups: 2, qualifiersPerGroup: 2, legs: 1 as const, bestOf: 1 as const }, { kind: 'single-elimination' as const, bestOf: 1 as const, finalBestOf: 1 as const }], tiebreaks: [] };
  await harness.lifecycle.launch({ ...harness.settings.settings.defaults, startsAt: '2026-12-26T19:00:00.000Z', size: 8, format, rewards: NO_REWARDS });
  assert.equal((await harness.player.saveProfile(member('1'), { power: 5 })).ok, true);
  assert.equal((await harness.player.register(member('1'), 'join')).ok, true);
  for (let i = 0; i < 20 && !(await harness.editions.latest())!.matches.some(match => match.phase === 1 && match.a); i++) await harness.lifecycle.forceNext();

  const edition = (await harness.editions.latest())!;
  const groupMatches = edition.matches.filter(match => match.phase === 0 && match.winner && !match.bye);
  const lastDay = Math.max(...groupMatches.map(match => match.round));
  const bracketNames = async () => (await harness.player.summary(member('1'))).edition!.phases[1].sections.flatMap(section => section.rounds).flatMap(round => round.matches).flatMap(match => [match.a, match.b]).filter(slot => slot.kind === 'entrant').length;
  for (const match of groupMatches.filter(candidate => candidate.round === lastDay)) assert.equal((await harness.player.reveal('1', { matchId: match.id }, edition.id)).ok, true);
  assert.equal(await bracketNames(), 0, 'la dernière journée seule ne suffit pas');
  for (const match of groupMatches.filter(candidate => candidate.round !== lastDay)) assert.equal((await harness.player.reveal('1', { matchId: match.id }, edition.id)).ok, true);
  assert.equal(await bracketNames(), 4, 'groupes tous vus : les demi-finales sont nommées');
});

test('anti-spoiler : le podium d’une ligue reste caché tant que toute la ligue n’a pas été vue', async () => {
  const harness = duel();
  const format = { phases: [{ kind: 'league' as const, legs: 1 as const, qualifiers: 2, bestOf: 1 as const }], tiebreaks: [] };
  await harness.lifecycle.launch({ ...harness.settings.settings.defaults, startsAt: '2026-12-26T19:00:00.000Z', size: 4, format, rewards: NO_REWARDS });
  assert.equal((await harness.player.saveProfile(member('1'), { power: 5 })).ok, true);
  assert.equal((await harness.player.register(member('1'), 'join')).ok, true);
  for (let i = 0; i < 20 && (await harness.editions.latest())!.status !== 'finished'; i++) await harness.lifecycle.forceNext();

  const edition = (await harness.editions.latest())!;
  assert.equal(edition.status, 'finished');
  const played = edition.matches.filter(match => match.winner && !match.bye);
  const lastDay = Math.max(...played.map(match => match.round));
  const podium = async () => {
    const summary = await harness.player.summary(member('1'));
    return { champion: summary.leaderboards?.podium.champion ?? null, hall: summary.hallOfFame[0]?.champion ?? null };
  };
  for (const match of played.filter(candidate => candidate.round === lastDay)) assert.equal((await harness.player.reveal('1', { matchId: match.id }, edition.id)).ok, true);
  assert.deepEqual(await podium(), { champion: null, hall: null }, 'la dernière journée seule ne donne pas le classement');
  assert.equal((await harness.player.revealFinal('1', edition.id)).ok, true);
  const shown = await podium();
  assert.ok(shown.champion && shown.hall, 'révéler le résultat final montre le podium');
});

test('anti-spoiler : quand le classement suisse départage les qualifiés, le tableau attend toute la suisse', async () => {
  const harness = duel();
  const format = { phases: [{ kind: 'swiss' as const, wins: 2, qualifiers: 3, bestOf: 1 as const }, { kind: 'single-elimination' as const, bestOf: 1 as const, finalBestOf: 1 as const }], tiebreaks: ['game-diff' as const] };
  await harness.lifecycle.launch({ ...harness.settings.settings.defaults, startsAt: '2026-12-26T19:00:00.000Z', size: 8, format, rewards: NO_REWARDS });
  assert.equal((await harness.player.saveProfile(member('1'), { power: 5 })).ok, true);
  assert.equal((await harness.player.register(member('1'), 'join')).ok, true);
  for (let i = 0; i < 20 && !(await harness.editions.latest())!.matches.some(match => match.phase === 1 && match.a); i++) await harness.lifecycle.forceNext();

  const edition = (await harness.editions.latest())!;
  const swiss = edition.matches.filter(match => match.phase === 0 && match.winner && !match.bye).sort((left, right) => left.round - right.round);
  const bracketNames = async () => (await harness.player.summary(member('1'))).edition!.phases[1].sections.flatMap(section => section.rounds).flatMap(round => round.matches).flatMap(match => [match.a, match.b]).filter(slot => slot.kind === 'entrant').length;
  for (const match of swiss.slice(0, -1)) assert.equal((await harness.player.reveal('1', { matchId: match.id }, edition.id)).ok, true);
  const swissRanks = async () => (await harness.player.summary(member('1'))).edition!.phases[0].sections[0].table?.ranks;
  assert.equal(await bracketNames(), 0, 'un seul match suisse caché suffit à masquer le tableau');
  assert.equal(await swissRanks(), 'record', 'suisse pas toute vue : rang au bilan, sans départage affirmé');
  assert.equal((await harness.player.reveal('1', { matchId: swiss.at(-1)!.id }, edition.id)).ok, true);
  assert.ok((await bracketNames()) >= 2, 'suisse vue : le tableau nomme les qualifiés');
  assert.equal(await swissRanks(), 'position', 'suisse vue : rangs du moteur, départages compris');
});

test('anti-spoiler : une exemption suisse ne coupe pas la chaîne, le match suivant attend le match d’avant l’exemption', async () => {
  const format = { phases: [{ kind: 'swiss' as const, wins: 2, qualifiers: 2, bestOf: 1 as const }], tiebreaks: [] };
  const finished = async (idPrefix: string) => {
    const harness = duel({ idPrefix });
    await harness.lifecycle.launch({ ...harness.settings.settings.defaults, startsAt: '2026-12-26T19:00:00.000Z', size: 5, format, rewards: NO_REWARDS });
    assert.equal((await harness.player.saveProfile(member('1'), { power: 5 })).ok, true);
    assert.equal((await harness.player.register(member('1'), 'join')).ok, true);
    for (let i = 0; i < 20 && (await harness.editions.latest())!.status !== 'finished'; i++) await harness.lifecycle.forceNext();
    return { harness, edition: (await harness.editions.latest())! };
  };
  const leak = (edition: Awaited<ReturnType<typeof finished>>['edition']) => {
    const byId = new Map(edition.matches.map(match => [match.id, match]));
    const dependsOn = (match: ArenaMatch | undefined, target: string): boolean =>
      Boolean(match) && (match!.id === target || match!.from.some(source => source !== null && dependsOn(byId.get(source.match), target)));
    for (const match of edition.matches.filter(candidate => !candidate.bye)) {
      const feeders = match.from.map(source => (source ? byId.get(source.match) : undefined));
      const exemption = feeders.find(feeder => feeder?.bye && feeder.from[0]);
      if (!exemption) continue;
      const before = byId.get(exemption.from[0]!.match)!;
      const other = feeders.find(feeder => feeder !== exemption);
      if (!dependsOn(other, before.id)) return { match, before };
    }
    return null;
  };

  let found: { harness: ReturnType<typeof duel>; edition: Awaited<ReturnType<typeof finished>>['edition']; match: ArenaMatch; before: ArenaMatch } | null = null;
  for (let attempt = 0; attempt < 40 && !found; attempt++) {
    const run = await finished(`exemption-${attempt}`);
    const chain = leak(run.edition);
    if (chain) found = { ...run, ...chain };
  }
  assert.ok(found, 'une exemption seule relie un match suisse au match d’avant');
  const { harness, edition, match, before } = found;
  const earlier = edition.matches.filter(candidate => !candidate.bye && candidate.winner && candidate.round < match.round).sort((left, right) => left.round - right.round);
  for (const other of earlier.filter(candidate => candidate.id !== before.id)) await harness.player.reveal('1', { matchId: other.id }, edition.id);
  const view = async () => allMatchViews((await harness.player.summary(member('1'))).edition!).find(candidate => candidate.id === match.id)!;
  const hidden = await view();
  assert.equal(hidden.watchable, false, `${match.id} attend ${before.id}, passé par l’exemption`);
  assert.ok([hidden.a, hidden.b].some(slot => slot.kind === 'hidden'));
  assert.equal((await harness.player.reveal('1', { matchId: match.id }, edition.id)).ok, false);

  for (const other of earlier) await harness.player.reveal('1', { matchId: other.id }, edition.id);
  assert.equal((await view()).watchable, true);
});

test('suisse hors bilan : le statut suit le quota de qualifiés, pas le seuil de victoires', async () => {
  for (const qualifiers of [3, 5]) {
    const harness = duel({ idPrefix: `quota-${qualifiers}` });
    const format = { phases: [{ kind: 'swiss' as const, wins: 2, qualifiers, bestOf: 1 as const }, { kind: 'single-elimination' as const, bestOf: 1 as const, finalBestOf: 1 as const }], tiebreaks: ['game-diff' as const] };
    await harness.lifecycle.launch({ ...harness.settings.settings.defaults, startsAt: '2026-12-26T19:00:00.000Z', size: 8, format, rewards: NO_REWARDS });
    assert.equal((await harness.player.saveProfile(member('1'), { power: 5 })).ok, true);
    assert.equal((await harness.player.register(member('1'), 'join')).ok, true);
    for (let i = 0; i < 20 && !(await harness.editions.latest())!.matches.some(match => match.phase === 1 && match.a); i++) await harness.lifecycle.forceNext();

    const edition = (await harness.editions.latest())!;
    const standings = async () => (await harness.player.summary(member('1'))).edition!.phases[0].sections[0].standings!;
    assert.ok((await standings()).every(standing => standing.status === 'active'), `${qualifiers} qualifiés : rien n’est décidé tant que la suisse n’est pas vue`);
    await harness.player.setAntiSpoiler('1', false);
    const final = await standings();
    const entered = new Set(edition.matches.filter(match => match.phase === 1).flatMap(match => [match.a, match.b]).filter(Boolean));
    assert.equal(entered.size, qualifiers);
    assert.deepEqual(
      final.filter(standing => standing.status === 'qualified').map(standing => standing.entrant.id).sort(),
      [...entered].sort(),
      `${qualifiers} qualifiés`,
    );
    assert.ok(final.slice(0, qualifiers).every(standing => standing.status === 'qualified'));
    assert.ok(final.slice(qualifiers).every(standing => standing.status === 'eliminated'));
  }
});

test('suisse en dernière phase, tout vu : le classement suit les départages, champion en tête', async () => {
  for (const size of [6, 8, 10, 12, 16]) {
    for (const wins of [2, 3]) {
      const harness = duel({ idPrefix: `suisse-${size}-${wins}` });
      const format = { phases: [{ kind: 'swiss' as const, wins, qualifiers: 2, bestOf: 3 as const }], tiebreaks: ['game-diff' as const] };
      await harness.lifecycle.launch({ ...harness.settings.settings.defaults, startsAt: '2026-12-26T19:00:00.000Z', size, format, rewards: NO_REWARDS });
      assert.equal((await harness.player.saveProfile(member('1'), { power: 5 })).ok, true);
      assert.equal((await harness.player.register(member('1'), 'join')).ok, true);
      for (let i = 0; i < 20 && (await harness.editions.latest())!.status !== 'finished'; i++) await harness.lifecycle.forceNext();
      await harness.player.setAntiSpoiler('1', false);
      const summary = await harness.player.summary(member('1'));
      const standings = summary.board!.phases[0].sections[0].standings!;
      const { podium } = summary.leaderboards!;
      assert.deepEqual(standings.slice(0, 2).map(standing => standing.entrant.id), [podium.champion!.id, podium.finalist!.id], `${size} joueurs, ${wins} victoires`);
    }
  }
});

test('ligue : vrai classement (rang moteur, départages, seuil de qualification) et rien ne fuit tant que l’anti-spoiler masque tout', async () => {
  const harness = duel();
  const format = FORMAT_PRESETS.find(preset => preset.id === 'league-playoffs')!.format;
  await harness.lifecycle.launch({ ...harness.settings.settings.defaults, startsAt: '2026-12-26T19:00:00.000Z', size: 6, format, rewards: NO_REWARDS });
  assert.equal((await harness.player.saveProfile(member('1'), { power: 5 })).ok, true);
  assert.equal((await harness.player.register(member('1'), 'join')).ok, true);
  const leaguePlayed = async () => {
    const latest = (await harness.editions.latest())!;
    return latest.matches.some(match => match.phase === 0) && latest.matches.filter(match => match.phase === 0).every(match => match.winner);
  };
  for (let i = 0; i < 20 && !(await leaguePlayed()); i++) await harness.lifecycle.forceNext();
  assert.ok(await leaguePlayed());
  const edition = (await harness.editions.latest())!;
  const league = async () => (await harness.player.summary(member('1'))).edition!.phases[0].sections[0];

  const masked = await league();
  assert.deepEqual(masked.table, {
    qualifying: 4,
    qualifyingTo: 'Élimination simple',
    recordTarget: null,
    tiebreaks: format.tiebreaks.map(key => ({ key, label: TIEBREAK_LABELS[key] })),
    ranks: 'position',
  });
  assert.deepEqual(
    masked.standings!.map(standing => standing.entrant.id),
    edition.entrants.map(entrant => entrant.id),
    'sans match vu, l’ordre est celui du tirage',
  );
  assert.ok(masked.standings!.every(standing => standing.wins + standing.losses + standing.gamesWon + standing.gamesLost + standing.buchholz === 0 && standing.status === 'active' && standing.behind));

  assert.equal((await harness.player.reveal('1', 'all', edition.id)).ok, true);
  const shown = await league();
  const plans = planFormat(edition.format, edition.size);
  const engine = rankedPhase(plans[0], edition.entrants.map(entrant => ({ id: entrant.id, lastMatch: null })), edition.matches, edition.format);
  assert.deepEqual(shown.standings!.map(standing => standing.entrant.id), engine.map(standing => standing.id));
  assert.deepEqual(shown.standings!.map(standing => standing.status), ['qualified', 'qualified', 'qualified', 'qualified', 'eliminated', 'eliminated']);
  assert.deepEqual(
    shown.standings!.map(standing => [standing.wins, standing.losses, standing.gamesWon, standing.gamesLost]),
    engine.map(standing => [standing.wins, standing.losses, standing.gamesWon, standing.gamesLost]),
  );

  assert.equal((await harness.player.conceal('1', edition.id)).ok, true);
  assert.deepEqual((await league()).standings!.map(standing => standing.entrant.id), edition.entrants.map(entrant => entrant.id), 'remasqué : retour à l’ordre du tirage');
});
