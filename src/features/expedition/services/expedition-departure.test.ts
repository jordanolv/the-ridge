import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags } from 'discord.js';
import type { ExpeditionRun } from '../expedition.types';
import { ExpeditionDepartureService } from './expedition-departure.service';
import { expeditionDepartureNonce, expeditionDeparturePayload } from './expedition.view';

const GUILD = 'guild-1';
const ACTIVITY = 'salon-activite';

function sampleRun(overrides: Partial<ExpeditionRun> = {}): ExpeditionRun {
  const startedAt = new Date(Date.UTC(2026, 11, 29, 12, 0, 0));
  const endsAt = new Date(startedAt.getTime() + 8 * 3_600_000);
  return {
    runId: '0123456789abcdef01234567',
    guildId: GUILD,
    userId: '123456789012345678',
    category: 'falaise',
    startedAt,
    endsAt,
    draw: { mountainId: 'Mont_Blanc', rarity: 'epic', isNew: true, fragments: 6, booster: false },
    status: 'active',
    price: 0,
    paidAt: null,
    paymentLogged: false,
    cancelReason: null,
    cancelledAt: null,
    arrivedNew: null,
    settledAt: null,
    publishStatus: null,
    publishAttempts: 0,
    publishLeaseUntil: null,
    firstPublishAttemptAt: null,
    publishReachedDiscord: false,
    nextAttemptAt: null,
    publishChannelId: null,
    publishedMessageId: null,
    publishError: null,
    ...overrides,
  };
}

test('annonce de départ : format Components V2, sans ping, nonce <= 25 distinct du retour, sans révéler la destination', () => {
  const run = sampleRun();
  const payload = expeditionDeparturePayload(run);
  assert.equal(payload.flags, MessageFlags.IsComponentsV2);
  assert.deepEqual(payload.allowedMentions, { parse: [] });
  assert.equal(payload.enforceNonce, true);
  assert.equal(payload.nonce, expeditionDepartureNonce(run.runId));
  assert.ok(payload.nonce.length <= 25);
  assert.notEqual(payload.nonce, run.runId);

  const json = JSON.stringify(payload.components.map(component => component.toJSON()));
  assert.ok(json.includes('<@123456789012345678>'));
  assert.ok(json.includes('Falaise'));
  assert.ok(json.includes('8 h'));
  assert.ok(json.includes(`<t:${Math.floor(run.endsAt.getTime() / 1000)}:R>`));
  assert.equal(json.includes('Mont_Blanc'), false);
  assert.equal(json.includes('epic'), false);
});

test('départ publié une seule fois par runId dans le salon d’activité', async () => {
  const sent: string[] = [];
  const service = new ExpeditionDepartureService({
    channelId: async () => ACTIVITY,
    send: async (channelId, run) => {
      sent.push(`${channelId}:${run.runId}`);
      return 'msg-1';
    },
    warn: async () => assert.fail('aucun avertissement attendu'),
  });

  const run = sampleRun();
  assert.deepEqual(await service.announce(run), { status: 'published', channelId: ACTIVITY, messageId: 'msg-1' });
  assert.deepEqual(await service.announce(run), { status: 'duplicate' });
  assert.deepEqual(sent, [`${ACTIVITY}:${run.runId}`]);
});

test('salon d’activité absent : ignoré sans erreur, avertissement limité à une fois par heure', async () => {
  let now = 10_000;
  const warnings: string[] = [];
  const service = new ExpeditionDepartureService({
    channelId: async () => null,
    send: async () => assert.fail('aucun envoi sans salon'),
    warn: async message => {
      warnings.push(message);
    },
    now: () => now,
  });

  assert.deepEqual(await service.announce(sampleRun({ runId: 'run-1' })), { status: 'skipped', reason: 'no-channel' });
  assert.deepEqual(await service.announce(sampleRun({ runId: 'run-2' })), { status: 'skipped', reason: 'no-channel' });
  assert.equal(warnings.length, 1);

  now += 3_600_000;
  assert.deepEqual(await service.announce(sampleRun({ runId: 'run-3' })), { status: 'skipped', reason: 'no-channel' });
  assert.equal(warnings.length, 2);
});

test('erreur Discord ou salon inaccessible : non bloquante, journalisée avec anti-spam', async () => {
  let now = 10_000;
  const warnings: string[] = [];
  const service = new ExpeditionDepartureService({
    channelId: async () => ACTIVITY,
    send: async () => {
      throw new Error('Permissions manquantes');
    },
    warn: async message => {
      warnings.push(message);
    },
    now: () => now,
  });

  const first = await service.announce(sampleRun({ runId: 'run-1' }));
  assert.deepEqual(first, { status: 'failed', channelId: ACTIVITY, error: 'Permissions manquantes' });
  const second = await service.announce(sampleRun({ runId: 'run-2' }));
  assert.equal(second.status, 'failed');
  assert.equal(warnings.length, 1);

  now += 3_600_000;
  await service.announce(sampleRun({ runId: 'run-3' }));
  assert.equal(warnings.length, 2);
});
