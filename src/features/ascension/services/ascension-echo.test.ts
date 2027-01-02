import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ContainerBuilder, MessageFlags, type MessageCreateOptions } from 'discord.js';
import type { AscensionRunFinishedEvent } from '../../../shared/ascension/ascension-events';
import type { ActivityEchoTarget, EchoDelivery, EchoDestination, RefugeEchoPublisher } from '../../../shared/refuge/activity-echo';
import { AscensionEchoService } from './ascension-echo.service';
import { ASCENSION_PB_ACCENT, ASCENSION_RECORD_ACCENT } from './ascension-echo.view';

const GUILD = '900000000000000001';
const ACTIVITY_CHANNEL = '900000000000000020';

type Json = { accent_color?: number; content?: string; custom_id?: string; components?: Json[] };

function cardDetails(message: MessageCreateOptions) {
  const [container] = (message.components ?? []) as ContainerBuilder[];
  const json = container.toJSON() as unknown as Json;
  const blocks = json.components ?? [];
  return {
    accentColor: json.accent_color,
    text: blocks.filter(block => block.content).map(block => block.content).join('\n'),
    buttons: blocks.flatMap(block => block.components ?? []).map(button => button.custom_id),
  };
}

function harness(targetOverrides: Partial<ActivityEchoTarget> = {}) {
  const sent: { channelId: string; message: MessageCreateOptions }[] = [];
  const refusals = new Map<string, EchoDelivery>();
  const threads = new Set<string>();
  const warnings: string[] = [];
  let failWith: Error | null = null;
  let now = Date.parse('2026-12-20T12:00:00Z');

  const target: ActivityEchoTarget = {
    guildId: GUILD,
    channelId: ACTIVITY_CHANNEL,
    contextualButtonsEnabled: true,
    activityButtons: { inventory: true, shop: true, cards: true, boosters: true, home: true, tcg: true, arena: true, ascension: true },
    ...targetOverrides,
  };

  const publisher: RefugeEchoPublisher = {
    async publish(channelId: string, build: (destination: EchoDestination) => MessageCreateOptions): Promise<EchoDelivery> {
      await new Promise(resolve => setImmediate(resolve));
      if (failWith) throw failWith;
      const refusal = refusals.get(channelId);
      if (refusal) return refusal;
      sent.push({ channelId, message: build({ inThread: threads.has(channelId) }) });
      return { ok: true };
    },
  };

  const service = new AscensionEchoService({
    target: async () => target,
    publisher,
    warn: async message => {
      warnings.push(message);
    },
    now: () => now,
  });

  return {
    service,
    sent,
    refusals,
    threads,
    warnings,
    setFail: (error: Error | null) => {
      failWith = error;
    },
    advance: (ms: number) => {
      now += ms;
    },
  };
}

function runEvent(overrides: Partial<AscensionRunFinishedEvent> = {}): AscensionRunFinishedEvent {
  return {
    courseId: 'ridge',
    courseName: 'Le Ridge',
    difficulty: 'moyen',
    userId: 'u1',
    rank: 2,
    improved: true,
    timeMs: 74_200,
    previousBestMs: 76_550,
    players: 8,
    characterId: 'guide',
    serverRecord: false,
    previousServerBestMs: null,
    dethronedUserId: null,
    ...overrides,
  };
}

test('écho Ascension : ignore toute tentative non-record', async () => {
  const h = harness();
  assert.deepEqual(await h.service.announce(runEvent({ improved: false })), { status: 'skipped', reason: 'not-improved' });
  assert.deepEqual(await h.service.announce({ courseId: 'ridge', userId: 'u1', rank: 1, improved: true }), { status: 'skipped', reason: 'not-improved' });
  assert.equal(h.sent.length, 0);
});

test('écho Ascension : record perso (nouveau ou amélioré) et record du serveur (premier, amélioré, détrônement)', async () => {
  const h = harness();

  const pbOutcome = await h.service.announce(runEvent());
  assert.deepEqual(pbOutcome, { status: 'published', channelId: ACTIVITY_CHANNEL, kind: 'personal-best' });
  const pbPost = h.sent[0].message;
  assert.equal(pbPost.flags, MessageFlags.IsComponentsV2);
  assert.deepEqual(pbPost.allowedMentions, { parse: [] });
  const pbCard = cardDetails(pbPost);
  assert.equal(pbCard.accentColor, ASCENSION_PB_ACCENT);
  assert.match(pbCard.text, /## 🧗 Nouveau record perso — Le Ridge/);
  assert.match(pbCard.text, /1:14\.20/);
  assert.match(pbCard.text, /−2,35 s/);
  assert.match(pbCard.text, /#2 sur 8 grimpeurs/);
  assert.deepEqual(pbCard.buttons, ['activity:open:ascension?course=ridge']);

  const recordOutcome = await h.service.announce(
    runEvent({
      userId: 'u2',
      rank: 1,
      timeMs: 68_000,
      previousBestMs: 71_000,
      serverRecord: true,
      previousServerBestMs: 70_500,
      dethronedUserId: 'u9',
    }),
  );
  assert.deepEqual(recordOutcome, { status: 'published', channelId: ACTIVITY_CHANNEL, kind: 'server-record' });
  const recordCard = cardDetails(h.sent[1].message);
  assert.equal(recordCard.accentColor, ASCENSION_RECORD_ACCENT);
  assert.match(recordCard.text, /## 👑 Nouveau record du serveur — Le Ridge/);
  assert.match(recordCard.text, /<@u2> détrône <@u9> sur \*\*Le Ridge\*\*/);
  assert.match(recordCard.text, /1:08\.00/);
  assert.match(recordCard.text, /−2,50 s/);
  assert.deepEqual(h.sent[1].message.allowedMentions, { parse: [] });

  const firstEver = await h.service.announce(
    runEvent({
      courseId: 'meleze',
      courseName: 'Le Mélèze',
      difficulty: 'facile',
      userId: 'u3',
      rank: 1,
      players: 1,
      timeMs: 42_100,
      previousBestMs: null,
      serverRecord: true,
      previousServerBestMs: null,
      dethronedUserId: null,
    }),
  );
  assert.deepEqual(firstEver, { status: 'published', channelId: ACTIVITY_CHANNEL, kind: 'server-record' });
  assert.match(cardDetails(h.sent[2].message).text, /signe le premier record du serveur sur \*\*Le Mélèze\*\*/);
});

test('écho Ascension anti-spam : cooldown par joueur et voie sur PB, le passage au record du serveur reste publié', async () => {
  const h = harness();
  assert.equal((await h.service.announce(runEvent({ timeMs: 74_000 }))).status, 'published');
  assert.deepEqual(await h.service.announce(runEvent({ timeMs: 72_000 })), { status: 'skipped', reason: 'cooldown' });

  assert.deepEqual(
    await h.service.announce(runEvent({ rank: 1, timeMs: 65_000, serverRecord: true, previousServerBestMs: 68_000, dethronedUserId: 'u9' })),
    { status: 'published', channelId: ACTIVITY_CHANNEL, kind: 'server-record' },
  );
  assert.deepEqual(
    await h.service.announce(runEvent({ rank: 1, timeMs: 64_000, serverRecord: true, previousServerBestMs: 65_000, dethronedUserId: null })),
    { status: 'skipped', reason: 'cooldown' },
  );

  assert.equal(
    (await h.service.announce(runEvent({ userId: 'u2', rank: 1, timeMs: 63_000, serverRecord: true, previousServerBestMs: 64_000, dethronedUserId: 'u1' }))).status,
    'published',
  );
  assert.equal((await h.service.announce(runEvent({ courseId: 'dent-du-givre', courseName: 'La Dent du Givre', timeMs: 120_000 }))).status, 'published');

  h.advance(300_000);
  assert.equal((await h.service.announce(runEvent({ timeMs: 70_000 }))).status, 'published');
});

test('écho Ascension : bouton contextuel retiré hors option ou dans un fil', async () => {
  const off = harness({ contextualButtonsEnabled: false });
  await off.service.announce(runEvent());
  assert.deepEqual(cardDetails(off.sent[0].message).buttons, []);

  const hidden = harness({
    activityButtons: { inventory: true, shop: true, cards: true, boosters: true, home: true, tcg: true, arena: true, ascension: false },
  });
  await hidden.service.announce(runEvent());
  assert.deepEqual(cardDetails(hidden.sent[0].message).buttons, []);

  const thread = harness();
  thread.threads.add(ACTIVITY_CHANNEL);
  await thread.service.announce(runEvent());
  assert.deepEqual(cardDetails(thread.sent[0].message).buttons, []);
});

test('écho Ascension non bloquant : salon absent, refus Discord ou erreur inattendue relâchent le cooldown', async () => {
  const unset = harness({ channelId: null });
  assert.deepEqual(await unset.service.announce(runEvent()), { status: 'skipped', reason: 'no-channel' });
  assert.deepEqual(unset.warnings, []);

  const locked = harness();
  locked.refusals.set(ACTIVITY_CHANNEL, { ok: false, reason: 'forbidden', detail: 'il me manque *Envoyer des messages*' });
  assert.deepEqual(await locked.service.announce(runEvent()), { status: 'skipped', reason: 'channel-unavailable' });
  assert.deepEqual(await locked.service.announce(runEvent()), { status: 'skipped', reason: 'channel-unavailable' });
  assert.equal(locked.warnings.length, 1);

  locked.refusals.clear();
  assert.equal((await locked.service.announce(runEvent())).status, 'published');

  const broken = harness();
  broken.setFail(new Error('Discord 503'));
  assert.deepEqual(await broken.service.announce(runEvent()), { status: 'skipped', reason: 'failed' });
  assert.equal(broken.warnings.length, 1);
  broken.setFail(null);
  assert.equal((await broken.service.announce(runEvent())).status, 'published');
});

test('les échos conservent le nom des anciens personnages et des skins', async () => {
  for (const [characterId, name] of [['givre', 'Givre'], ['iron-man', 'Iron Man'], ['astronaute', 'Astronaute']]) {
    const h = harness();
    await h.service.announce(runEvent({ characterId }));
    assert.ok(cardDetails(h.sent[0].message).text.includes(name));
  }
});
