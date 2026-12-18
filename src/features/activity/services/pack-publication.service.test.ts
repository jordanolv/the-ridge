import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeClock, memoryPackOpeningStore } from '../testing/pack-opening-fakes';
import { reservedRecord, type PackOpeningRecord } from './pack-opening.store';
import { PackPublicationService, PublicationRefusedError, type PackPublicationGateway } from './pack-publication.service';

const CHANNEL = 'salon-packs';
const DEADLINE_MS = 50_000;

interface Posted {
  id: string;
  openingId: string;
}

function harness({ channel = CHANNEL as string | null } = {}) {
  const clock = fakeClock();
  const { store, records } = memoryPackOpeningStore();
  const posted: Posted[] = [];
  const announced: string[] = [];
  const reports: string[] = [];
  let sendCalls = 0;
  let onSend: (opening: PackOpeningRecord) => Promise<void> = async () => undefined;

  const gateway: PackPublicationGateway = {
    async findExisting(_channelId, opening) {
      return posted.find(message => message.openingId === opening.openingId)?.id ?? null;
    },
    async send(_channelId, opening) {
      sendCalls++;
      await new Promise(resolve => setTimeout(resolve, 2));
      await onSend(opening);
      const message = { id: `m${posted.length + 1}`, openingId: opening.openingId };
      posted.push(message);
      return message.id;
    },
  };

  const service = new PackPublicationService({
    store,
    gateway,
    channelId: async () => channel,
    announce: opening => void announced.push(opening.openingId),
    report: async (_opening, outcome) => void reports.push(`${outcome.status}: ${outcome.error}`),
    now: clock.now,
  });

  const opened = (openingId = 'o1') => {
    records.set(openingId, {
      ...reservedRecord({ openingId, userId: 'alice', guildId: 'g', requestId: `r-${openingId}`, tier: 'falaise', createdAt: new Date(clock.now()) }),
      state: 'opened',
      cards: [{ mountainId: 'Everest', rarity: 'legendary', isDuplicate: false, fragmentsGained: 0, expeditionsAwarded: 0 }],
      publishStatus: 'pending',
      publishDeadlineAt: new Date(clock.now() + DEADLINE_MS),
    });
    return openingId;
  };

  return {
    service,
    records,
    clock,
    posted,
    announced,
    reports,
    opened,
    sendCalls: () => sendCalls,
    onSend: (handler: typeof onSend) => (onSend = handler),
  };
}

test('fin d’animation et filet de sécurité en même temps : une seule publication, une seule entrée au fil', async () => {
  const h = harness();
  const id = h.opened();
  h.clock.advance(DEADLINE_MS + 1);

  await Promise.all([h.service.reveal(id), h.service.sweep(), h.service.reveal(id), h.service.sweep()]);

  assert.equal(h.posted.length, 1);
  assert.equal(h.sendCalls(), 1);
  assert.deepEqual(h.announced, [id]);
  assert.equal(h.records.get(id)!.publishStatus, 'published');
  assert.equal(h.records.get(id)!.publishedMessageId, 'm1');
});

test('Activity fermée en pleine animation : rien avant l’échéance, puis une publication et une seule', async () => {
  const h = harness();
  const id = h.opened();

  await h.service.sweep();
  assert.equal(h.posted.length, 0);
  assert.deepEqual(h.announced, []);

  h.clock.advance(DEADLINE_MS + 1);
  await h.service.sweep();
  await h.service.sweep();
  await h.service.reveal(id);

  assert.equal(h.posted.length, 1);
  assert.deepEqual(h.announced, [id]);
});

test('réponse de Discord perdue après l’envoi : la tentative suivante retrouve le message au lieu d’en poster un second', async () => {
  const h = harness();
  const id = h.opened();
  let firstAttempt = true;
  h.onSend(async () => {
    if (!firstAttempt) return;
    firstAttempt = false;
    h.posted.push({ id: 'm-fantome', openingId: id });
    throw new Error('The operation was aborted due to timeout');
  });

  assert.equal(await h.service.reveal(id), 'pending');
  assert.equal(h.posted.length, 1);

  await h.service.sweep();
  assert.equal(h.sendCalls(), 1, 'le renvoi attend son délai');

  h.clock.advance(60_000);
  await h.service.sweep();

  assert.equal(h.posted.length, 1);
  assert.equal(h.sendCalls(), 1);
  assert.equal(h.records.get(id)!.publishStatus, 'published');
  assert.equal(h.records.get(id)!.publishedMessageId, 'm-fantome');
});

test('processus arrêté pendant la publication : le bail expire et la reprise ne double pas le message', async () => {
  const h = harness();
  const id = h.opened();
  const record = h.records.get(id)!;
  Object.assign(record, { publishStatus: 'publishing', publishAttempts: 1, publishLeaseUntil: new Date(h.clock.now() + 1000), revealedAt: new Date(h.clock.now()) });
  h.posted.push({ id: 'm-avant-crash', openingId: id });

  await h.service.sweep();
  assert.equal(record.publishStatus, 'publishing', 'bail encore valide : personne ne reprend');

  h.clock.advance(5_000);
  await h.service.sweep();

  assert.equal(h.posted.length, 1);
  assert.equal(h.sendCalls(), 0);
  assert.equal(h.records.get(id)!.publishedMessageId, 'm-avant-crash');
});

test('salon non configuré : ouverture ignorée et journalisée une fois, sans boucle', async () => {
  const h = harness({ channel: null });
  const id = h.opened();

  assert.equal(await h.service.reveal(id), 'skipped');
  h.clock.advance(3600_000);
  await h.service.sweep();
  await h.service.reveal(id);

  assert.equal(h.sendCalls(), 0);
  assert.deepEqual(h.reports, ['skipped: Aucun salon de publication configuré']);
  assert.deepEqual(h.announced, [id], 'le fil du camp reçoit quand même le tirage');
});

test('permission manquante : échec définitif journalisé une fois, aucune nouvelle tentative', async () => {
  const h = harness();
  const id = h.opened();
  h.onSend(async () => {
    throw new PublicationRefusedError('Permissions manquantes dans <#salon-packs> : AttachFiles');
  });

  assert.equal(await h.service.reveal(id), 'failed');
  h.clock.advance(3600_000);
  await h.service.sweep();

  assert.equal(h.sendCalls(), 1);
  assert.deepEqual(h.reports, ['failed: Permissions manquantes dans <#salon-packs> : AttachFiles']);
});

test('Discord indisponible : nouvelles tentatives espacées puis abandon journalisé, sans boucle infinie', async () => {
  const h = harness();
  const id = h.opened();
  h.onSend(async () => {
    throw new Error('503 Service Unavailable');
  });

  await h.service.reveal(id);
  for (let i = 0; i < 20; i++) {
    h.clock.advance(10 * 60_000);
    await h.service.sweep();
  }

  assert.equal(h.sendCalls(), 5);
  assert.equal(h.records.get(id)!.publishStatus, 'failed');
  assert.equal(h.reports.length, 1);
});

test('ouverture inconnue ou pas encore tirée : rien n’est publié', async () => {
  const h = harness();
  h.records.set('en-cours', reservedRecord({ openingId: 'en-cours', userId: 'alice', guildId: 'g', requestId: 'r-x', tier: 'sentier', createdAt: new Date(h.clock.now()) }));

  assert.equal(await h.service.reveal('inconnue'), null);
  assert.equal(await h.service.reveal('en-cours'), null);
  assert.equal(h.sendCalls(), 0);
  assert.deepEqual(h.announced, []);
});
