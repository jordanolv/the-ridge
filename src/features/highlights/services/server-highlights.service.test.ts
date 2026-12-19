import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVITY_CHANNEL,
  GUILD,
  PANEL_CHANNEL,
  RL_CHANNEL,
  highlightSettings,
  highlightsHarness,
  rlMember,
  rlRank,
} from '../testing/highlight-fakes';
import { RL_OBSERVATION_THROTTLE_MS } from './server-highlights.service';

const AFTER_THROTTLE = RL_OBSERVATION_THROTTLE_MS / 1000 + 1;
const leader = (userId: string, exp = 5000) => ({ userId, level: 12, exp });
const streak = (userId: string, value: number, seriesStartDay = '2026-12-01') => ({ userId, streak: value, seriesStartDay });
const actions = (announcement: { buttons: { action: string }[] }) => announcement.buttons.map(button => button.action);

test('RL : le premier relevé enregistre les ranks déjà en place sans rien annoncer', async () => {
  const { service, publisher, store } = highlightsHarness();
  const published = await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(16), rlRank(15, 'standard')), rlMember('u2', rlRank(18))]);
  assert.equal(published, 0);
  assert.equal(publisher.published.length, 0);
  assert.equal(store.rlRankDocs.size, 3);
});

test('RL : un rang supérieur est annoncé une fois dans le salon RL avec ses boutons', async () => {
  const { service, publisher, advance } = highlightsHarness();
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(15))]);
  advance(AFTER_THROTTLE);
  assert.equal(await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(16))]), 1);
  advance(AFTER_THROTTLE);
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(16))]);

  assert.equal(publisher.published.length, 1);
  const [announcement] = publisher.published;
  assert.equal(announcement.kind, 'rl-rank-up');
  assert.equal(announcement.channelId, RL_CHANNEL);
  assert.match(announcement.lines.join('\n'), /<@u1> passe \*\*Champion I\*\* en Doubles/);
  assert.deepEqual(actions(announcement), ['rl-rank', 'rl-leaderboard']);
});

test('RL : même rang revu (simple changement de division) ou baisse : aucune annonce', async () => {
  const { service, publisher, advance } = highlightsHarness();
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(16))]);
  for (const tier of [16, 15, 16, 15]) {
    advance(AFTER_THROTTLE);
    await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(tier))]);
  }
  assert.equal(publisher.published.length, 0);
});

test('RL : redescendre puis remonter sous ou au record annoncé ne ré-annonce pas, même après le cooldown', async () => {
  const { service, publisher, advance } = highlightsHarness();
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(15))]);
  advance(AFTER_THROTTLE);
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(16))]);
  advance(AFTER_THROTTLE);
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(15))]);
  advance(7200);
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(16))]);
  assert.equal(publisher.published.length, 1);
});

test('RL : un nouveau record pendant le cooldown attend la fin du cooldown puis est annoncé', async () => {
  const { service, publisher, advance } = highlightsHarness(highlightSettings({ highlights: { highlightCooldownSeconds: 600 } }));
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(15))]);
  advance(AFTER_THROTTLE);
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(16))]);
  advance(AFTER_THROTTLE);
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(17))]);
  assert.equal(publisher.published.length, 1);

  advance(600);
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(17))]);
  assert.equal(publisher.published.length, 2);
  assert.match(publisher.published[1].lines.join('\n'), /Champion II/);
});

test('RL : chaque playlist a son propre record', async () => {
  const { service, publisher, advance } = highlightsHarness();
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(16, 'doubles'), rlRank(15, 'standard'))]);
  advance(AFTER_THROTTLE);
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(16, 'doubles'), rlRank(16, 'standard'))]);
  assert.equal(publisher.published.length, 1);
  assert.match(publisher.published[0].lines.join('\n'), /standard/);
});

test('RL : désactivé, la montée est enregistrée en silence et ne ressort pas à la réactivation', async () => {
  const harness = highlightsHarness(highlightSettings({ highlights: { rlRankUpEnabled: false } }));
  const { service, publisher, advance, state } = harness;
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(15))]);
  advance(AFTER_THROTTLE);
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(16))]);
  state.settings = highlightSettings();
  advance(AFTER_THROTTLE);
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(16))]);
  assert.equal(publisher.published.length, 0);
});

test('RL : interrupteur général coupé, salon absent ou salon du Refuge : rien n’est publié', async () => {
  for (const settings of [
    highlightSettings({ highlights: { enabled: false } }),
    highlightSettings({ rocketLeagueChannelId: null }),
    highlightSettings({ rocketLeagueChannelId: PANEL_CHANNEL }),
  ]) {
    const { service, publisher, advance } = highlightsHarness(settings);
    await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(15))]);
    advance(AFTER_THROTTLE);
    await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(16))]);
    assert.equal(publisher.published.length, 0);
  }
});

test('RL : sans boutons contextuels, l’annonce part sans bouton', async () => {
  const { service, publisher, advance } = highlightsHarness(highlightSettings({ contextualButtonsEnabled: false }));
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(15))]);
  advance(AFTER_THROTTLE);
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(16))]);
  assert.deepEqual(publisher.published[0].buttons, []);
});

test('RL : une erreur Discord est journalisée sans remonter ni ré-annoncer ensuite', async () => {
  const { service, publisher, logs, advance } = highlightsHarness();
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(15))]);
  publisher.failWith = new Error('Missing Access');
  advance(AFTER_THROTTLE);
  assert.equal(await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(16))]), 0);
  assert.equal(logs.length, 1);
  assert.match(logs[0].message, /Missing Access/);
  publisher.failWith = null;
  advance(7200);
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(16))]);
  assert.equal(publisher.published.length, 0);
});

test('RL : un relevé identique dans la minute n’est pas relu en base', async () => {
  const { service, store } = highlightsHarness();
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(15))]);
  store.rlRankDocs.clear();
  await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(15))]);
  assert.equal(store.rlRankDocs.size, 0);
});

test('RL : config illisible : erreur journalisée, aucune exception', async () => {
  const { service, state, logs } = highlightsHarness();
  state.settingsError = new Error('Mongo down');
  assert.equal(await service.rlRanksObserved(GUILD, [rlMember('u1', rlRank(15))]), 0);
  assert.match(logs[0].message, /Mongo down/);
});

test('n°1 : le premier relevé enregistre le leader en place sans annonce', async () => {
  const { service, publisher, state, store } = highlightsHarness();
  state.leader = leader('u1');
  assert.equal(await service.checkLeader(GUILD), 'bootstrap');
  assert.equal(await service.checkLeader(GUILD), 'unchanged');
  assert.equal(publisher.published.length, 0);
  assert.equal(store.leaderDocs.get(GUILD)?.userId, 'u1');
});

test('n°1 : classement vide : rien à faire', async () => {
  const { service } = highlightsHarness();
  assert.equal(await service.checkLeader(GUILD), 'none');
});

test('n°1 : un nouveau leader est annoncé une fois dans le salon d’activité', async () => {
  const { service, publisher, state } = highlightsHarness();
  state.leader = leader('u1');
  await service.checkLeader(GUILD);
  state.leader = leader('u2', 6000);
  assert.equal(await service.checkLeader(GUILD), 'published');
  assert.equal(await service.checkLeader(GUILD), 'unchanged');

  assert.equal(publisher.published.length, 1);
  const [announcement] = publisher.published;
  assert.equal(announcement.channelId, ACTIVITY_CHANNEL);
  assert.match(announcement.lines.join('\n'), /<@u2> prend la tête .* détrône <@u1>/);
  assert.match(announcement.lines.join('\n'), /6\s000 XP/);
  assert.deepEqual(actions(announcement), ['leaderboard', 'profile']);
});

test('n°1 : une oscillation rapide est bloquée par le cooldown', async () => {
  const { service, publisher, state, advance } = highlightsHarness(highlightSettings({ highlights: { highlightCooldownSeconds: 600 } }));
  state.leader = leader('u1');
  await service.checkLeader(GUILD);
  state.leader = leader('u2');
  await service.checkLeader(GUILD);
  for (const userId of ['u1', 'u2', 'u1', 'u2']) {
    advance(60);
    state.leader = leader(userId);
    await service.checkLeader(GUILD);
  }
  assert.equal(publisher.published.length, 1);

  advance(600);
  assert.equal(await service.checkLeader(GUILD), 'unchanged');
  assert.equal(publisher.published.length, 1);
});

test('n°1 : un changement qui tient au-delà du cooldown est annoncé à la fin du cooldown', async () => {
  const { service, publisher, state, advance } = highlightsHarness(highlightSettings({ highlights: { highlightCooldownSeconds: 600 } }));
  state.leader = leader('u1');
  await service.checkLeader(GUILD);
  state.leader = leader('u2');
  await service.checkLeader(GUILD);
  advance(60);
  state.leader = leader('u3');
  assert.equal(await service.checkLeader(GUILD), 'cooldown');
  advance(600);
  assert.equal(await service.checkLeader(GUILD), 'published');
  assert.match(publisher.published[1].lines.join('\n'), /<@u3> .* détrône <@u2>/);
});

test('n°1 : désactivé ou sans salon, le leader est suivi en silence', async () => {
  for (const settings of [
    highlightSettings({ highlights: { leaderboardLeaderEnabled: false } }),
    highlightSettings({ highlights: { enabled: false } }),
    highlightSettings({ activityChannelId: null }),
    highlightSettings({ activityChannelId: PANEL_CHANNEL }),
  ]) {
    const { service, publisher, state, store } = highlightsHarness(settings);
    state.leader = leader('u1');
    await service.checkLeader(GUILD);
    state.leader = leader('u2');
    assert.equal(await service.checkLeader(GUILD), 'silenced');
    assert.equal(store.leaderDocs.get(GUILD)?.userId, 'u2');
    state.settings = highlightSettings();
    assert.equal(await service.checkLeader(GUILD), 'unchanged');
    assert.equal(publisher.published.length, 0);
  }
});

test('n°1 : erreur Discord journalisée, pas de seconde tentative', async () => {
  const { service, publisher, state, logs } = highlightsHarness();
  state.leader = leader('u1');
  await service.checkLeader(GUILD);
  publisher.failWith = new Error('Unknown Channel');
  state.leader = leader('u2');
  assert.equal(await service.checkLeader(GUILD), 'failed');
  assert.match(logs[0].message, /Unknown Channel/);
  publisher.failWith = null;
  assert.equal(await service.checkLeader(GUILD), 'unchanged');
});

test('n°1 : boutons retirés sans boutons contextuels ou quand l’action Refuge est coupée', async () => {
  const { service, publisher, state } = highlightsHarness(highlightSettings({ enabledActions: new Set(['leaderboard']) }));
  state.leader = leader('u1');
  await service.checkLeader(GUILD);
  state.leader = leader('u2');
  await service.checkLeader(GUILD);
  assert.deepEqual(actions(publisher.published[0]), ['leaderboard']);

  const off = highlightsHarness(highlightSettings({ contextualButtonsEnabled: false }));
  off.state.leader = leader('u1');
  await off.service.checkLeader(GUILD);
  off.state.leader = leader('u2');
  await off.service.checkLeader(GUILD);
  assert.deepEqual(off.publisher.published[0].buttons, []);
});

test('Daily : hors palier, rien n’est fait', async () => {
  const { service, publisher } = highlightsHarness();
  assert.equal(await service.dailyStreakReached(GUILD, streak('u1', 8)), null);
  assert.equal(publisher.published.length, 0);
});

test('Daily : un palier est annoncé une seule fois par série, quel que soit le point d’entrée', async () => {
  const { service, publisher } = highlightsHarness();
  assert.deepEqual(await service.dailyStreakReached(GUILD, streak('u1', 7)), { milestone: 7, status: 'published' });
  assert.deepEqual(await service.dailyStreakReached(GUILD, streak('u1', 7)), { milestone: 7, status: 'duplicate' });

  assert.equal(publisher.published.length, 1);
  const [announcement] = publisher.published;
  assert.equal(announcement.channelId, ACTIVITY_CHANNEL);
  assert.match(announcement.lines.join('\n'), /<@u1> atteint \*\*7 jours\*\*/);
  assert.deepEqual(actions(announcement), ['daily']);
});

test('Daily : une nouvelle série qui atteint le même palier est annoncée à nouveau', async () => {
  const { service, publisher } = highlightsHarness();
  await service.dailyStreakReached(GUILD, streak('u1', 7, '2026-11-01'));
  await service.dailyStreakReached(GUILD, streak('u1', 7, '2026-12-10'));
  await service.dailyStreakReached(GUILD, streak('u2', 7, '2026-12-10'));
  assert.equal(publisher.published.length, 3);
});

test('Daily : les paliers viennent de la config du Dashboard', async () => {
  const { service, publisher } = highlightsHarness(highlightSettings({ highlights: { dailyStreakMilestones: [3, 5] } }));
  assert.equal(await service.dailyStreakReached(GUILD, streak('u1', 7)), null);
  assert.deepEqual(await service.dailyStreakReached(GUILD, streak('u1', 5)), { milestone: 5, status: 'published' });
  assert.equal(publisher.published.length, 1);
});

test('Daily : toggles coupés, salon absent ou salon du Refuge : rien n’est publié ni réservé', async () => {
  const cases = [
    { settings: highlightSettings({ highlights: { dailyStreakEnabled: false } }), status: 'disabled' },
    { settings: highlightSettings({ highlights: { enabled: false } }), status: 'disabled' },
    { settings: highlightSettings({ activityChannelId: null }), status: 'no-channel' },
    { settings: highlightSettings({ activityChannelId: PANEL_CHANNEL }), status: 'no-channel' },
  ];
  for (const { settings, status } of cases) {
    const { service, publisher, store } = highlightsHarness(settings);
    assert.deepEqual(await service.dailyStreakReached(GUILD, streak('u1', 7)), { milestone: 7, status });
    assert.equal(publisher.published.length, 0);
    assert.equal(store.dailyDocs.size, 0);
  }
});

test('Daily : erreur Discord : statut failed, journalisé, jamais d’exception', async () => {
  const { service, publisher, logs } = highlightsHarness();
  publisher.failWith = new Error('Missing Permissions');
  assert.deepEqual(await service.dailyStreakReached(GUILD, streak('u1', 14)), { milestone: 14, status: 'failed' });
  assert.match(logs[0].message, /Missing Permissions/);
});

test('Daily : config illisible : null, journalisé', async () => {
  const { service, state, logs } = highlightsHarness();
  state.settingsError = new Error('Mongo down');
  assert.equal(await service.dailyStreakReached(GUILD, streak('u1', 7)), null);
  assert.equal(logs.length, 1);
});

test('Daily : sans boutons contextuels, l’annonce part sans bouton', async () => {
  const { service, publisher } = highlightsHarness(highlightSettings({ contextualButtonsEnabled: false }));
  await service.dailyStreakReached(GUILD, streak('u1', 30));
  assert.deepEqual(publisher.published[0].buttons, []);
});
