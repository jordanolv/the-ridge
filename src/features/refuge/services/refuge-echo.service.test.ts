import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags, TextDisplayBuilder } from 'discord.js';
import { ACTIVITY_CHANNEL, echoHarness, REFUGE_CHANNEL, refugeConfigWith, RL_CHANNEL, setEcho } from '../testing/refuge-echo-fakes';
import type { RefugeEchoRequest } from './refuge-echo.service';

function request(overrides: Partial<RefugeEchoRequest> = {}): RefugeEchoRequest {
  return {
    config: refugeConfigWith(),
    key: 'profile',
    userId: 'u1',
    target: 'activityChannelId',
    headline: '👤 <@u1> présente son profil',
    card: { embeds: [new EmbedBuilder().setTitle('Profil')] },
    ...overrides,
  };
}

test('publicEcho always : publie dans le salon cible, sans mentionner personne', async () => {
  const h = echoHarness();
  const outcome = await h.echo.publish(request());
  assert.deepEqual(outcome, { status: 'posted', channelId: ACTIVITY_CHANNEL });
  assert.equal(h.publisher.sent.length, 1);
  const { message } = h.publisher.sent[0];
  assert.equal(message.content, '👤 <@u1> présente son profil');
  assert.deepEqual(message.allowedMentions, { parse: [] });
  assert.equal(message.embeds?.length, 1);
});

test('publicEcho off : aucune publication, zéro erreur', async () => {
  const h = echoHarness();
  const config = refugeConfigWith(settings => setEcho(settings, 'balance', 'off'));
  assert.deepEqual(await h.echo.publish(request({ config, key: 'balance' })), { status: 'skipped', reason: 'off' });
  assert.equal(h.publisher.sent.length, 0);
  assert.deepEqual(h.warnings, []);
});

test('milestone_only : rien sans jalon, publication quand le jalon est atteint', async () => {
  const h = echoHarness();
  const config = refugeConfigWith(settings => setEcho(settings, 'daily', 'milestone_only'));
  assert.deepEqual(await h.echo.publish(request({ config, key: 'daily' })), { status: 'skipped', reason: 'no-milestone' });
  assert.deepEqual(await h.echo.publish(request({ config, key: 'daily', milestone: true })), { status: 'posted', channelId: ACTIVITY_CHANNEL });
});

test('cooldown : deux clics du même membre ne publient qu une fois, un autre membre publie le sien', async () => {
  const h = echoHarness();
  assert.equal((await h.echo.publish(request())).status, 'posted');
  assert.deepEqual(await h.echo.publish(request()), { status: 'skipped', reason: 'cooldown' });
  assert.equal((await h.echo.publish(request({ userId: 'u2' }))).status, 'posted');
  assert.equal((await h.echo.publish(request({ key: 'leaderboard' }))).status, 'posted');
  assert.equal(h.publisher.sent.length, 3);
});

test('cooldown : deux clics simultanés ne publient qu une fois', async () => {
  const h = echoHarness();
  const outcomes = await Promise.all([h.echo.publish(request()), h.echo.publish(request())]);
  assert.deepEqual(outcomes.map(outcome => outcome.status).sort(), ['posted', 'skipped']);
  assert.equal(h.publisher.sent.length, 1);
});

test('cooldown : la durée vient de la config de l action, puis le membre peut republier', async () => {
  const h = echoHarness();
  const config = refugeConfigWith(settings => setEcho(settings, 'profile', 'always', 60));
  await h.echo.publish(request({ config }));
  h.clock.now += 59_000;
  assert.deepEqual(await h.echo.publish(request({ config })), { status: 'skipped', reason: 'cooldown' });
  h.clock.now += 1_000;
  assert.equal((await h.echo.publish(request({ config }))).status, 'posted');
});

test('cooldown à 0 : chaque clic publie', async () => {
  const h = echoHarness();
  const config = refugeConfigWith(settings => setEcho(settings, 'profile', 'always', 0));
  await h.echo.publish(request({ config }));
  await h.echo.publish(request({ config }));
  assert.equal(h.publisher.sent.length, 2);
});

test('cooldown par serveur : le même membre publie sur un autre serveur', async () => {
  const h = echoHarness();
  await h.echo.publish(request());
  const other = { ...refugeConfigWith(), guildId: '900000000000000002' };
  assert.equal((await h.echo.publish(request({ config: other }))).status, 'posted');
});

test('salon cible : repli sur le salon déjà réglé ailleurs, rien si aucun salon', async () => {
  const h = echoHarness();
  assert.deepEqual(await h.echo.publish(request({ key: 'rl-rank', target: 'rocketLeagueChannelId' })), { status: 'posted', channelId: RL_CHANNEL });
  const config = refugeConfigWith(settings => {
    settings.activityChannelId = null;
  });
  assert.deepEqual(await h.echo.publish(request({ config })), { status: 'skipped', reason: 'no-channel' });
  assert.deepEqual(h.warnings, []);
});

test('anti-pollution : jamais d écho dans le salon du Refuge, même mal configuré', async () => {
  const h = echoHarness();
  const configured = refugeConfigWith(settings => {
    settings.activityChannelId = REFUGE_CHANNEL;
  });
  assert.deepEqual(await h.echo.publish(request({ config: configured })), { status: 'skipped', reason: 'refuge-channel' });

  const published = refugeConfigWith(settings => {
    settings.panelChannelId = null;
    settings.activityChannelId = REFUGE_CHANNEL;
  });
  assert.deepEqual(await h.echo.publish(request({ config: published })), { status: 'skipped', reason: 'refuge-channel' });
  assert.equal(h.publisher.sent.length, 0);
  assert.equal(h.warnings.length, 1);
});

test('salon supprimé ou sans droits : avertissement journalisé une fois, cooldown non consommé', async () => {
  const h = echoHarness();
  h.publisher.refusals.set(ACTIVITY_CHANNEL, { ok: false, reason: 'forbidden', detail: 'il me manque *Joindre des fichiers*' });
  assert.deepEqual(await h.echo.publish(request()), { status: 'skipped', reason: 'channel-unavailable' });
  assert.deepEqual(await h.echo.publish(request()), { status: 'skipped', reason: 'channel-unavailable' });
  assert.equal(h.warnings.length, 1);
  assert.match(h.warnings[0], /inaccessible \(il me manque \*Joindre des fichiers\*\)/);

  h.publisher.refusals.clear();
  assert.equal((await h.echo.publish(request())).status, 'posted');
});

test('erreur Discord inattendue : l écho échoue sans lever et le membre peut réessayer', async () => {
  const h = echoHarness();
  h.publisher.failWith = new Error('Service Unavailable');
  assert.deepEqual(await h.echo.publish(request()), { status: 'skipped', reason: 'failed' });
  assert.match(h.warnings[0], /Service Unavailable/);
  h.publisher.failWith = null;
  assert.equal((await h.echo.publish(request())).status, 'posted');
});

test('boutons contextualisés : le point d entrée ajoute ses lignes sous l écho', async () => {
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('refuge:action:profile').setLabel('Mon profil').setStyle(ButtonStyle.Secondary));
  const tabs = new ActionRowBuilder<ButtonBuilder>().addComponents(new ButtonBuilder().setCustomId('me:tab').setLabel('Onglet').setStyle(ButtonStyle.Primary));
  const seen: string[] = [];
  const h = echoHarness({
    components: ({ key, settings, inThread, existing }) => {
      seen.push(`${key}:${settings.contextualButtonsEnabled}:${inThread}:${existing.length}`);
      return [row];
    },
  });
  await h.echo.publish(request({ card: { components: [tabs] } }));
  h.publisher.threads.add(RL_CHANNEL);
  await h.echo.publish(request({ key: 'rl-rank', target: 'rocketLeagueChannelId' }));
  assert.deepEqual(seen, ['profile:true:false:1', 'rl-rank:true:true:0']);
  assert.deepEqual(h.publisher.sent[0].message.components, [tabs, row]);
});

test('isEchoChannel : vrai seulement pour le salon où l écho partirait', async () => {
  const h = echoHarness();
  const { settings } = refugeConfigWith();
  assert.equal(await h.echo.isEchoChannel(settings, 'activityChannelId', ACTIVITY_CHANNEL), true);
  assert.equal(await h.echo.isEchoChannel(settings, 'rocketLeagueChannelId', RL_CHANNEL), true);
  assert.equal(await h.echo.isEchoChannel(settings, 'activityChannelId', RL_CHANNEL), false);
  assert.equal(await h.echo.isEchoChannel(settings, 'activityChannelId', null), false);
  assert.equal(await h.echo.isEchoChannel(settings, 'collectionChannelId', REFUGE_CHANNEL), false);
});

test('carte Components V2 : le titre devient le premier bloc de texte', async () => {
  const h = echoHarness();
  const body = new TextDisplayBuilder().setContent('Classement');
  await h.echo.publish(request({ key: 'leaderboard', card: { components: [body], componentsV2: true } }));
  const { message } = h.publisher.sent[0];
  assert.equal(message.flags, MessageFlags.IsComponentsV2);
  assert.equal(message.content, undefined);
  const [headline, rest] = message.components as TextDisplayBuilder[];
  assert.equal(headline.data.content, '👤 <@u1> présente son profil');
  assert.equal(rest, body);
});
