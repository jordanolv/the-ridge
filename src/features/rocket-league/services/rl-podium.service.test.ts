import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PrimeError } from './prime.client';
import { podiumDue } from './rl-podium.service';
import { MONDAY_10H_PARIS, baseline, rankHarness } from '../testing/rl-rank-fakes';

const NOW_S = MONDAY_10H_PARIS.getTime() / 1000;
const WEEK_AGO = NOW_S - 7 * 86400;

function weekWithThreePlayers() {
  const h = rankHarness();
  h.prime.player('acc-a', 'Alpha', 32, 140, 40);
  h.prime.player('acc-b', 'Bravo', 29, 60, 18);
  h.prime.player('acc-c', 'Charlie', 27, 30, 2);
  h.links.add('a', 'acc-a', baseline(WEEK_AGO, 700, 100, 30));
  h.links.add('b', 'acc-b', baseline(WEEK_AGO, 600, 50, 10));
  h.links.add('c', 'acc-c', baseline(WEEK_AGO, 650, 20, 1));
  return h;
}

test('le podium part le lundi à partir de 10 h (Paris), pas avant ni un autre jour', () => {
  assert.equal(podiumDue(MONDAY_10H_PARIS), true);
  assert.equal(podiumDue(new Date('2026-12-14T08:55:00Z')), false);
  assert.equal(podiumDue(new Date('2026-12-15T09:05:00Z')), false);
});

test('le lundi, le podium est calculé, payé une fois par membre, publié, et les relevés renouvelés', async () => {
  const h = weekWithThreePlayers();
  h.looks.set('a', '2026');
  assert.equal(await h.services.podium.tick(), 'posted');
  assert.equal(h.discord.posts.length, 1);
  assert.equal(h.discord.posts[0].image?.toString(), 'podium:2027', 'publication sans demandeur : DA par défaut');
  const [wins, mmr, mvp] = h.discord.posts[0].view.podium.categories;
  assert.deepEqual(wins.entries.map((e) => [e.discordId, e.value]), [['a', 40], ['b', 10], ['c', 10]]);
  assert.deepEqual(mmr.entries.map((e) => [e.discordId, e.value]), [['b', 80], ['a', 40]]);
  assert.deepEqual(mvp.entries.map((e) => [e.discordId, e.value]), [['b', 80], ['a', 25], ['c', 10]]);
  assert.deepEqual(h.minted.map((m) => [m.discordId, m.amount]), [['b', 30], ['a', 20], ['c', 10]]);
  assert.ok(h.minted.every((m) => m.reason.startsWith('Podium Rocket League 2026-W51')));
  assert.ok(h.links.links.every((l) => l.baseline?.takenAt === NOW_S));

  const callsAfterFirst = h.prime.calls.length;
  assert.equal(await h.services.podium.tick(), 'already-done');
  assert.equal(h.discord.posts.length, 1);
  assert.equal(h.prime.calls.length, callsAfterFirst);
});

test('un redémarrage entre le paiement et la publication ne paie personne deux fois', async () => {
  const h = weekWithThreePlayers();
  h.discord.failPost = new Error('Missing Access');
  assert.equal(await h.services.podium.tick(), 'post-failed');
  const paid = h.minted.length;
  assert.ok(paid > 0);
  const calls = h.prime.calls.length;

  h.discord.failPost = null;
  assert.equal(await h.services.podium.tick(), 'posted');
  assert.equal(h.minted.length, paid);
  assert.equal(h.prime.calls.length, calls);
  assert.equal(h.podiums.podiums.get('2026-W51')?.postAttempts, 1);
});

test('après six échecs de publication, le podium de la semaine est abandonné', async () => {
  const h = weekWithThreePlayers();
  h.discord.failPost = new Error('Missing Access');
  for (let i = 0; i < 6; i++) assert.equal(await h.services.podium.tick(), 'post-failed');
  assert.equal(await h.services.podium.tick(), 'gave-up');
});

test('Prime en panne : rien n est figé ni payé, nouvel essai espacé, sans le jeton dans le journal', async () => {
  const h = weekWithThreePlayers();
  h.prime.failWith = new PrimeError('Skills/GetPlayersSkills', 403, 'AccessExpired secret-token');
  assert.equal(await h.services.podium.tick(), 'failed');
  assert.equal(h.podiums.podiums.size, 0);
  assert.equal(h.minted.length, 0);
  assert.ok(h.logs.every((l) => !l.message.includes('secret-token')));
  h.prime.failWith = null;
  assert.equal(await h.services.podium.tick(), 'waiting');
  h.clock.now = new Date(MONDAY_10H_PARIS.getTime() + 10 * 60_000);
  assert.equal(await h.services.podium.tick(), 'posted');
});

test('une statistique en échec empêche de figer un podium partiel et garde les anciens relevés', async () => {
  const h = weekWithThreePlayers();
  h.prime.stats.set('acc-b', { Wins: 60 });
  assert.equal(await h.services.podium.tick(), 'failed');
  assert.equal(h.podiums.podiums.size, 0);
  assert.equal(h.minted.length, 0);
  assert.ok(h.links.links.every((l) => l.baseline?.takenAt === WEEK_AGO));
});

test('un versement en cours sur une autre instance n est pas compté comme fait ; réservation abandonnée : pas de second versement', async () => {
  const h = weekWithThreePlayers();
  const claim = h.rewards.claim.bind(h.rewards);
  h.rewards.claim = async (week, discordId, category, amount, nowS) => {
    if (discordId !== 'b') return claim(week, discordId, category, amount, nowS);
    await claim(week, discordId, category, amount, nowS);
    return false;
  };
  assert.equal(await h.services.podium.tick(), 'posted');
  assert.equal(h.podiums.podiums.get('2026-W51')?.rewardsPaid, false);
  assert.equal(h.minted.some((m) => m.discordId === 'b'), false);

  h.clock.now = new Date(MONDAY_10H_PARIS.getTime() + 16 * 60_000);
  assert.equal(await h.services.podium.tick(), 'already-done');
  assert.equal(h.podiums.podiums.get('2026-W51')?.rewardsPaid, true);
  assert.equal(h.minted.some((m) => m.discordId === 'b'), false);
  assert.ok(h.logs.some((l) => l.title === 'Récompense RL incertaine'));
});

test('un podium figé le lundi est terminé le mardi si le bot était arrêté', async () => {
  const h = weekWithThreePlayers();
  h.discord.failPost = new Error('Bot arrêté');
  assert.equal(await h.services.podium.tick(), 'post-failed');
  h.discord.failPost = null;
  h.clock.now = new Date('2026-12-15T15:00:00Z');
  assert.equal(await h.services.podium.tick(), 'posted');
  h.clock.now = new Date('2026-12-16T15:00:00Z');
  assert.equal(await h.services.podium.tick(), 'not-due');
});

test('des versements toujours refusés sont abandonnés après six passages', async () => {
  const h = weekWithThreePlayers();
  h.failMintFor.add('a');
  for (let i = 0; i < 6; i++) await h.services.podium.tick();
  assert.equal(h.podiums.podiums.get('2026-W51')?.rewardsPaid, true);
  assert.ok(h.logs.some((l) => l.title === 'Récompenses RL abandonnées'));
  assert.equal(await h.services.podium.tick(), 'already-done');
});

test('un membre lié absent de la réponse Skills empêche aussi de figer le podium', async () => {
  const h = weekWithThreePlayers();
  h.prime.skills.delete('acc-c');
  assert.equal(await h.services.podium.tick(), 'failed');
  assert.equal(h.podiums.podiums.size, 0);
  assert.equal(h.minted.length, 0);
});

test('des relevés pas encore renouvelés (redémarrage) le sont au passage suivant', async () => {
  const h = weekWithThreePlayers();
  h.discord.failPost = new Error('Missing Access');
  await h.services.podium.tick();
  const frozen = h.podiums.podiums.get('2026-W51');
  assert.ok(frozen);
  frozen.baselinesSaved = false;
  for (const link of h.links.links) link.baseline = baseline(WEEK_AGO, 1, 1, 1);
  h.discord.failPost = null;
  assert.equal(await h.services.podium.tick(), 'posted');
  assert.ok(h.links.links.every((l) => l.baseline?.takenAt === NOW_S));
  assert.equal(h.podiums.podiums.get('2026-W51')?.baselinesSaved, true);
});

test('deux instances du bot ne publient le podium qu une fois et ne paient qu une fois', async () => {
  const first = weekWithThreePlayers();
  const second = rankHarness({ shared: first });
  const outcomes = await Promise.all([first.services.podium.tick(), second.services.podium.tick()]);
  assert.deepEqual(outcomes.sort(), ['already-done', 'posted']);
  assert.equal(first.discord.posts.length, 1);
  assert.deepEqual(first.minted.map((m) => m.discordId).sort(), ['a', 'b', 'c']);
});

test('un versement refusé libère la réservation et est repris au passage suivant, même après publication', async () => {
  const h = weekWithThreePlayers();
  h.failMintFor.add('a');
  assert.equal(await h.services.podium.tick(), 'posted');
  assert.equal(h.rewards.claims.has('2026-W51:a'), false);
  assert.ok(h.logs.some((l) => l.title === 'Récompense RL non versée'));
  assert.equal(h.podiums.podiums.get('2026-W51')?.rewardsPaid, false);

  h.failMintFor.clear();
  assert.equal(await h.services.podium.tick(), 'already-done');
  assert.deepEqual(h.minted.filter((m) => m.discordId === 'a').map((m) => m.amount), [20]);
  assert.equal(h.podiums.podiums.get('2026-W51')?.rewardsPaid, true);
  assert.equal(await h.services.podium.tick(), 'already-done');
  assert.equal(h.minted.filter((m) => m.discordId === 'a').length, 1);
});

test('sans relevé de base récent, un membre n entre pas au podium ; personne ne joue : rien n est publié', async () => {
  const h = rankHarness();
  h.prime.player('acc-a', 'Alpha', 32, 140, 40);
  h.links.add('a', 'acc-a', baseline(NOW_S - 20 * 86400, 700, 100, 30));
  assert.equal(await h.services.podium.tick(), 'empty');
  assert.equal(h.discord.posts.length, 0);
  assert.equal(h.minted.length, 0);
  assert.equal(h.links.links[0].baseline?.takenAt, NOW_S);
});

test('podium désactivé, sans salon, sans jeton ou hors créneau : aucun appel Prime', async () => {
  const disabled = weekWithThreePlayers();
  disabled.config.settings.podiumEnabled = false;
  assert.equal(await disabled.services.podium.tick(), 'disabled');
  const noChannel = weekWithThreePlayers();
  noChannel.config.settings.podiumChannelId = null;
  assert.equal(await noChannel.services.podium.tick(), 'disabled');
  const noToken = rankHarness({ token: null });
  assert.equal(await noToken.services.podium.tick(), 'disabled');
  const tuesday = rankHarness({ now: new Date('2026-12-15T09:05:00Z') });
  assert.equal(await tuesday.services.podium.tick(), 'not-due');
  for (const h of [disabled, noChannel, noToken, tuesday]) assert.equal(h.prime.calls.length, 0);
});

test('le podium de test se publie sans payer ni renouveler les relevés', async () => {
  const h = weekWithThreePlayers();
  const result = await h.services.podium.postTest();
  assert.deepEqual(result, { outcome: 'posted', participants: 3 });
  assert.equal(h.discord.posts[0].view.test, true);
  assert.equal(h.minted.length, 0);
  assert.equal(h.podiums.podiums.size, 0);
  assert.ok(h.links.links.every((l) => l.baseline?.takenAt === WEEK_AGO));
});
