import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ActionRowBuilder, ButtonBuilder, MessageFlags, TextDisplayBuilder } from 'discord.js';
import { contextualEchoRows } from '../../features/refuge/services/refuge-contextual-buttons';
import { ACTIVITY_CHANNEL, echoHarness, GUILD, refugeConfigWith, setEcho } from '../../features/refuge/testing/refuge-echo-fakes';
import type { DailyClaimOutcome } from '../../features/user/services/daily.service';
import { publishActivityDailyEcho } from './activity-daily-echo';

function dailyOutcome(overrides: Partial<DailyClaimOutcome> = {}): DailyClaimOutcome {
  return {
    ok: true,
    money: 8,
    xp: 65,
    expeditions: { count: 0, tiers: [], summary: '' },
    mountain: null,
    story: 'Une belle éclaircie sur les crêtes.',
    balance: 140,
    status: {
      hasAccount: true,
      canClaim: false,
      nextAvailableAt: Date.parse('2026-12-20T23:00:00Z'),
      lastClaimedAt: Date.parse('2026-12-20T12:00:00Z'),
      totalDailies: 12,
      streak: 3,
    },
    streakHighlight: null,
    ...overrides,
  };
}

const buttonIdsOf = (components: unknown) =>
  ((components ?? []) as unknown[])
    .filter((c): c is ActionRowBuilder<ButtonBuilder> => c instanceof ActionRowBuilder)
    .flatMap(r => r.components.map(b => (b.toJSON() as { custom_id: string }).custom_id));

test('daily depuis Activity : publie en V2 sans bannière dans #activité avec les boutons contextuels', async () => {
  const h = echoHarness({ components: contextualEchoRows });
  const config = refugeConfigWith();

  const outcome = await publishActivityDailyEcho(GUILD, 'u1', dailyOutcome(), {
    loadConfig: async () => config,
    echo: h.echo,
  });

  assert.deepEqual(outcome, { status: 'posted', channelId: ACTIVITY_CHANNEL });
  const [post] = h.publisher.in(ACTIVITY_CHANNEL);
  assert.equal(post.message.flags, MessageFlags.IsComponentsV2);
  assert.deepEqual(post.message.allowedMentions, { parse: [] });
  assert.equal(post.message.files, undefined);
  const [headline] = post.message.components as [TextDisplayBuilder];
  assert.equal(headline.toJSON().content, '🎁 <@u1> a récupéré son daily');
  assert.deepEqual(buttonIdsOf(post.message.components), ['activity:open:home', 'activity:open:inventory', 'activity:open:shop']);
});

test('daily depuis Activity : aucun doublon quand la Vie du serveur a déjà annoncé le palier de série', async () => {
  const h = echoHarness({ components: contextualEchoRows });
  const config = refugeConfigWith();

  for (const status of ['published', 'duplicate'] as const) {
    const outcome = await publishActivityDailyEcho(
      GUILD,
      'u1',
      dailyOutcome({
        status: { ...dailyOutcome().status, streak: 7 },
        streakHighlight: { milestone: 7, status },
      }),
      { loadConfig: async () => config, echo: h.echo },
    );
    assert.deepEqual(outcome, { status: 'skipped', reason: 'already-announced' });
  }
  assert.equal(h.publisher.sent.length, 0);
});

test('daily depuis Activity : respecte milestone_only, off, anti-spam et erreurs non bloquantes', async () => {
  const h = echoHarness({ components: contextualEchoRows });
  const milestoneOnly = refugeConfigWith(settings => setEcho(settings, 'daily', 'milestone_only'));
  assert.deepEqual(
    await publishActivityDailyEcho(GUILD, 'u1', dailyOutcome(), { loadConfig: async () => milestoneOnly, echo: h.echo }),
    { status: 'skipped', reason: 'no-milestone' },
  );

  const off = refugeConfigWith(settings => setEcho(settings, 'daily', 'off'));
  assert.deepEqual(
    await publishActivityDailyEcho(GUILD, 'u1', dailyOutcome(), { loadConfig: async () => off, echo: h.echo }),
    { status: 'skipped', reason: 'off' },
  );

  const always = refugeConfigWith();
  assert.equal((await publishActivityDailyEcho(GUILD, 'u1', dailyOutcome(), { loadConfig: async () => always, echo: h.echo })).status, 'posted');
  assert.deepEqual(
    await publishActivityDailyEcho(GUILD, 'u1', dailyOutcome(), { loadConfig: async () => always, echo: h.echo }),
    { status: 'skipped', reason: 'cooldown' },
  );

  const failed = await publishActivityDailyEcho(GUILD, 'u2', dailyOutcome(), {
    loadConfig: async () => {
      throw new Error('Mongo indisponible');
    },
    echo: h.echo,
  });
  assert.deepEqual(failed, { status: 'skipped', reason: 'failed' });
});
