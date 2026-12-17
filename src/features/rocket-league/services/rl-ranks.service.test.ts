import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PrimeError } from './prime.client';
import { cleanEpicName } from './rl-ranks.service';
import { MONDAY_10H_PARIS, RankHarness, baseline, rankHarness } from '../testing/rl-rank-fakes';

const NOW_S = MONDAY_10H_PARIS.getTime() / 1000;

function holdSkills(h: RankHarness, accountId: string): () => void {
  let release!: () => void;
  h.prime.skillsGates.set(accountId, new Promise((resolve) => { release = resolve; }));
  return release;
}

test('lier un pseudo Epic enregistre le compte, prend un premier relevé et pose le rôle', async () => {
  const h = rankHarness();
  h.prime.player('acc-a', 'Alpha', 30.15, 120, 30, 13);
  assert.deepEqual(await h.services.ranks.link('a', ' Alpha '), { outcome: 'linked', epicName: 'Alpha' });
  assert.equal(h.links.links[0].accountId, 'acc-a');
  assert.equal(h.links.links[0].baseline?.wins, 120);
  assert.equal(h.links.links[0].baseline?.takenAt, NOW_S);
  assert.deepEqual([...h.roles.syncs[0].plan], [['a', ['r-diamond']]]);
  assert.equal(h.roles.syncs[0].scope.stripUnlisted, false);
});

test('un compte Epic ne se lie qu à un seul membre, et un pseudo inconnu est refusé', async () => {
  const h = rankHarness();
  h.prime.player('acc-a', 'Alpha', 30, 120, 30);
  await h.services.ranks.link('a', 'Alpha');
  assert.deepEqual(await h.services.ranks.link('b', 'alpha'), { outcome: 'taken' });
  assert.deepEqual(await h.services.ranks.link('b', 'Inconnu'), { outcome: 'not-found' });
  assert.deepEqual(await h.services.ranks.link('b', '   '), { outcome: 'invalid' });
  assert.equal(h.links.links.length, 1);
});

test('relier le même compte garde son relevé, en changer le remplace', async () => {
  const h = rankHarness();
  h.prime.player('acc-a', 'Alpha', 30, 120, 30);
  h.prime.player('acc-z', 'Zulu', 25, 10, 1);
  h.links.add('a', 'acc-a', baseline(NOW_S - 3 * 86400, 600, 100, 20));
  await h.services.ranks.link('a', 'Alpha');
  assert.equal(h.links.links[0].baseline?.wins, 100);
  await h.services.ranks.link('a', 'Zulu');
  assert.equal(h.links.links[0].accountId, 'acc-z');
  assert.equal(h.links.links[0].baseline?.wins, 10);
});

test('/rl delier pendant le relevé de /rl lier : le rôle retiré n est pas reposé', async () => {
  const h = rankHarness();
  h.prime.player('acc-a', 'Alpha', 30, 120, 30);
  const releaseSkills = holdSkills(h, 'acc-a');
  const linking = h.services.ranks.link('a', 'Alpha');
  while (!h.prime.calls.includes('skills:1')) await new Promise((resolve) => setImmediate(resolve));
  const unlinking = h.services.ranks.unlink('a');
  releaseSkills();
  await Promise.all([linking, unlinking]);
  assert.equal(h.links.links.length, 0);
  assert.deepEqual(h.roles.syncs.at(-1)?.plan.get('a') ?? [], []);
});

test('un relevé tardif d un ancien compte n écrase pas celui du compte lié depuis', async () => {
  const h = rankHarness();
  h.links.add('a', 'acc-b', null);
  await h.links.saveBaseline('a', 'acc-a', baseline(NOW_S, 600, 999, 99));
  assert.equal(h.links.links[0].baseline, null);
});

test('Prime en panne pendant la liaison : échec propre, sans le jeton', async () => {
  const h = rankHarness();
  h.prime.failWith = new PrimeError('Resolver/ResolveUser', null, 'TimedOut secret-token');
  const result = await h.services.ranks.link('a', 'Alpha');
  assert.equal(result.outcome, 'failed');
  assert.ok(result.outcome === 'failed' && !result.error.includes('secret-token'));
  assert.equal(h.links.links.length, 0);
});

test('sans jeton, tout est désactivé sans appel', async () => {
  const h = rankHarness({ token: null });
  assert.equal(h.services.enabled, false);
  assert.deepEqual(await h.services.ranks.link('a', 'Alpha'), { outcome: 'disabled' });
  assert.deepEqual(await h.services.ranks.rankOf('a'), { outcome: 'disabled' });
  assert.deepEqual(await h.services.ranks.standings(), { outcome: 'disabled' });
  assert.equal(await h.services.ranks.rolesTick(), 'not-due');
  assert.equal(h.prime.calls.length, 0);
});

test('le rank d un membre est mis en cache : deux /rl rank de suite n appellent Prime qu une fois', async () => {
  const h = rankHarness();
  h.prime.player('acc-a', 'Alpha', 30, 120, 30);
  h.links.add('a', 'acc-a', null);
  assert.deepEqual(await h.services.ranks.rankOf('b'), { outcome: 'not-linked' });
  const first = await h.services.ranks.rankOf('a');
  assert.equal(first.outcome, 'ok');
  assert.ok(first.outcome === 'ok' && first.ranks[0].mmr === 700 && first.totals.wins === 120);
  const calls = h.prime.calls.length;
  await h.services.ranks.rankOf('a');
  assert.equal(h.prime.calls.length, calls);
});

test('le classement interroge Prime en un seul lot pour tous les membres liés', async () => {
  const h = rankHarness();
  h.prime.player('acc-a', 'Alpha', 30, 1, 1, 12);
  h.prime.player('acc-b', 'Bravo', 40, 1, 1, 16);
  h.links.add('a', 'acc-a', null);
  h.links.add('b', 'acc-b', null);
  const result = await h.services.ranks.standings();
  assert.ok(result.outcome === 'ok');
  assert.deepEqual(result.standings[1].rows.map((r) => r.discordId), ['b', 'a']);
  assert.deepEqual(h.prime.calls, ['skills:2']);
});

test('les ranks connus (overlay) se lisent sans appel Prime : relevé en base ou cache, le plus récent', async () => {
  const h = rankHarness();
  h.prime.player('acc-a', 'Alpha', 30, 1, 1, 12);
  h.links.add('a', 'acc-a', baseline(NOW_S - 6 * 86400, 600, 1, 1));
  h.links.add('b', 'acc-b', baseline(NOW_S - 2 * 86400, 900, 1, 1));
  h.links.add('c', 'acc-c', null);
  await h.services.ranks.rankOf('a');
  const calls = h.prime.calls.length;

  const known = await h.services.ranks.knownStandings();
  assert.equal(h.prime.calls.length, calls);
  assert.ok(known);
  assert.equal(known.linkedCount, 3);
  assert.deepEqual(known.standings[1].rows.map((r) => [r.discordId, r.rank.mmr]), [['a', 700], ['b', 900]]);
  assert.deepEqual([...known.takenAt], [['a', NOW_S], ['b', NOW_S - 2 * 86400]]);
  assert.equal(await rankHarness({ token: null }).services.ranks.knownStandings(), null);
});

test('les ranks connus d un seul membre (overlay) se lisent sans appel Prime', async () => {
  const h = rankHarness();
  h.prime.player('acc-a', 'Alpha', 30, 1, 1, 12);
  h.links.add('a', 'acc-a', baseline(NOW_S - 6 * 86400, 600, 1, 1));
  h.links.add('c', 'acc-c', null);
  await h.services.ranks.rankOf('a');
  const calls = h.prime.calls.length;

  const mine = await h.services.ranks.knownRanksOf('a');
  assert.equal(mine?.known?.takenAt, NOW_S);
  assert.equal(mine?.known?.ranks[0].mmr, 700);
  assert.deepEqual(await h.services.ranks.knownRanksOf('z'), { link: null, known: null });
  assert.equal((await h.services.ranks.knownRanksOf('c'))?.known, null);
  assert.equal(h.prime.calls.length, calls);
  assert.equal(await rankHarness({ token: null }).services.ranks.knownRanksOf('a'), null);
});

test('la synchro des rôles retire les rôles des non-liés mais pas des liés dont Prime n a rien renvoyé', async () => {
  const h = rankHarness();
  h.prime.player('acc-a', 'Alpha', 30, 1, 1, 11);
  h.links.add('a', 'acc-a', null);
  h.links.add('ghost', 'acc-ghost', null);
  const status = await h.services.ranks.syncRoles();
  assert.equal(status.problem, null);
  const sync = h.roles.syncs[0];
  assert.deepEqual([...sync.plan], [['a', ['r-plat']]]);
  assert.deepEqual(sync.managed, ['r-plat', 'r-diamond']);
  assert.equal(sync.scope.stripUnlisted, true);
  assert.deepEqual([...sync.scope.untouched], ['ghost']);
});

test('la synchro quotidienne ne part qu une fois par jour, après 10 h, et rien sans rôle configuré', async () => {
  const h = rankHarness();
  h.prime.player('acc-a', 'Alpha', 30, 1, 1, 11);
  h.links.add('a', 'acc-a', null);
  assert.equal(await h.services.ranks.rolesTick(), 'synced');
  assert.equal(await h.services.ranks.rolesTick(), 'not-due');
  h.roles.problemText = 'Il manque au bot la permission « Gérer les rôles »';
  h.clock.now = new Date(MONDAY_10H_PARIS.getTime() + 86400_000);
  assert.equal(await h.services.ranks.rolesTick(), 'synced');
  assert.ok(h.logs.some((l) => l.message.includes('Gérer les rôles')));

  const unconfigured = rankHarness();
  unconfigured.config.settings.rankRoles = [];
  assert.equal(await unconfigured.services.ranks.rolesTick(), 'not-due');
  const early = rankHarness({ now: new Date('2026-12-14T08:30:00Z') });
  assert.equal(await early.services.ranks.rolesTick(), 'not-due');
});

test('délier retire le lien et le rôle de rank du membre', async () => {
  const h = rankHarness();
  h.links.add('a', 'acc-a', null);
  assert.equal(await h.services.ranks.unlink('a'), true);
  assert.equal(await h.services.ranks.unlink('a'), false);
  assert.deepEqual([...h.roles.syncs[0].plan], [['a', []]]);
});

test('un pseudo vide, trop long ou avec des caractères de contrôle est refusé', () => {
  assert.equal(cleanEpicName('  Joueur  '), 'Joueur');
  assert.equal(cleanEpicName(''), null);
  assert.equal(cleanEpicName('a'.repeat(65)), null);
  assert.equal(cleanEpicName('bad\nname'), null);
});
