import { test } from 'node:test';
import assert from 'node:assert/strict';
import { peakHuntersTargetResolver } from '../../../shared/refuge/peak-hunters-channel';
import { fakeClock, memoryPackOpeningStore } from '../testing/pack-opening-fakes';
import { reservedRecord, type PackOpeningRecord } from './pack-opening.store';
import { extractHistoryMessage, findExistingPublication, type HistoryMessage } from './pack-publication.runtime';
import {
  PackPublicationService,
  PublicationRefusedError,
  type ExistingPublicationCheck,
  type PackPublicationDeps,
  type PackPublicationGateway,
} from './pack-publication.service';
import { isPublicationOf, packPublication, publicationFileName } from './pack-publication.view';

const CHANNEL = 'salon-packs';
const DEADLINE_MS = 50_000;
const DAY_MS = 24 * 3600_000;

interface Posted {
  id: string;
  channelId: string;
  openingId: string;
}

function harness({ channel = CHANNEL as string | null, resolveChannel }: { channel?: string | null; resolveChannel?: PackPublicationDeps['channelId'] } = {}) {
  const clock = fakeClock();
  const { store, records } = memoryPackOpeningStore();
  let currentChannel = channel;
  const posted: Posted[] = [];
  const announced: string[] = [];
  const reports: string[] = [];
  let sendCalls = 0;
  let findCalls = 0;
  let onSend: (opening: PackOpeningRecord, channelId: string) => Promise<void> = async () => undefined;
  let onFind: ((channelId: string, opening: PackOpeningRecord) => Promise<ExistingPublicationCheck>) | null = null;

  const gateway: PackPublicationGateway = {
    async findExisting(channelId, opening) {
      findCalls++;
      if (onFind) return onFind(channelId, opening);
      const match = posted.find(message => message.channelId === channelId && message.openingId === opening.openingId);
      return match ? { status: 'found', messageId: match.id } : { status: 'absent' };
    },
    async send(channelId, opening) {
      sendCalls++;
      await new Promise(resolve => setTimeout(resolve, 2));
      await onSend(opening, channelId);
      const message = { id: `m${posted.length + 1}`, channelId, openingId: opening.openingId };
      posted.push(message);
      return message.id;
    },
  };

  const service = new PackPublicationService({
    store,
    gateway,
    channelId: resolveChannel ?? (async () => currentChannel),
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
    store,
    records,
    clock,
    posted,
    announced,
    reports,
    opened,
    setChannel: (next: string | null) => (currentChannel = next),
    sendCalls: () => sendCalls,
    findCalls: () => findCalls,
    onSend: (handler: typeof onSend) => (onSend = handler),
    onFind: (handler: typeof onFind) => (onFind = handler),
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
  h.onSend(async (_opening, channelId) => {
    if (!firstAttempt) return;
    firstAttempt = false;
    h.posted.push({ id: 'm-fantome', channelId, openingId: id });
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

test('processus arrêté pendant la publication : le bail expire et la reprise retrouve le message dans le salon d’origine', async () => {
  const h = harness();
  const id = h.opened();
  const record = h.records.get(id)!;
  Object.assign(record, {
    publishStatus: 'publishing',
    publishChannelId: CHANNEL,
    publishAttempts: 1,
    publishLeaseUntil: new Date(h.clock.now() + 1000),
    revealedAt: new Date(h.clock.now()),
  });
  h.posted.push({ id: 'm-avant-crash', channelId: CHANNEL, openingId: id });
  h.setChannel('autre-salon');

  await h.service.sweep();
  assert.equal(record.publishStatus, 'publishing', 'bail encore valide : personne ne reprend');

  h.clock.advance(5_000);
  await h.service.sweep();

  assert.equal(h.posted.length, 1);
  assert.equal(h.sendCalls(), 0);
  assert.equal(h.records.get(id)!.publishedMessageId, 'm-avant-crash');
  assert.equal(h.records.get(id)!.publishChannelId, CHANNEL);
});

test('envoi ambigu invérifiable au-delà du plafond d’historique : aucun renvoi aveugle, échec journalisé', async () => {
  const h = harness();
  const id = h.opened();
  h.onSend(async () => {
    throw new Error('socket timeout');
  });
  assert.equal(await h.service.reveal(id), 'pending');

  h.onFind(async () => ({ status: 'uncertain', scanned: 1000 }));
  h.clock.advance(60_000);
  await h.service.sweep();

  assert.equal(h.sendCalls(), 1, 'aucun renvoi aveugle quand la vérification est incertaine');
  assert.equal(h.records.get(id)!.publishStatus, 'failed');
  assert.equal(h.reports.length, 1);
  assert.match(h.reports[0], /^failed: .*1000 messages/);
});

test('envoi ambigu repris au-delà de 24 h : réconcilie le message s’il existe, sinon échoue explicitement sans renvoi ni perte silencieuse', async () => {
  const h = harness();
  const foundId = h.opened('o-trouve');
  Object.assign(h.records.get(foundId)!, {
    publishStatus: 'publishing',
    publishChannelId: CHANNEL,
    publishAttempts: 1,
    publishLeaseUntil: new Date(h.clock.now() + 1_000),
    revealedAt: new Date(h.clock.now()),
  });
  h.posted.push({ id: 'm-poste-avant-panne', channelId: CHANNEL, openingId: foundId });

  const absentId = h.opened('o-absent');
  Object.assign(h.records.get(absentId)!, {
    publishStatus: 'publishing',
    publishChannelId: CHANNEL,
    publishAttempts: 1,
    publishLeaseUntil: new Date(h.clock.now() + 1_000),
    revealedAt: new Date(h.clock.now()),
  });

  h.clock.advance(DAY_MS + 60_000);
  await h.service.sweep();

  assert.equal(h.sendCalls(), 0);
  assert.equal(h.records.get(foundId)!.publishStatus, 'published');
  assert.equal(h.records.get(foundId)!.publishedMessageId, 'm-poste-avant-panne');

  assert.equal(h.records.get(absentId)!.publishStatus, 'failed');
  assert.equal(h.reports.length, 1);
  assert.match(h.reports[0], /^failed: Ouverture expirée \(> 24 h\)/);
});

test('ouverture jamais tentée expirée (> 24 h) : échec journalisé, pas de spam tardif ni d’ignorance silencieuse', async () => {
  const h = harness();
  const id = h.opened();
  h.clock.advance(DAY_MS + 60_000);
  await h.service.sweep();

  assert.equal(h.sendCalls(), 0);
  assert.equal(h.records.get(id)!.publishStatus, 'failed');
  assert.equal(h.reports.length, 1);
  assert.match(h.reports[0], /^failed: Ouverture expirée \(> 24 h\)/);
});

test('recherche paginée dans Discord : retrouve un message au-delà de 50 messages et renvoie uncertain si le plafond est atteint', async () => {
  const createdAt = 1_000_000;
  const opening: PackOpeningRecord = {
    ...reservedRecord({ openingId: 'o-loin', userId: 'alice', guildId: 'g', requestId: 'r-loin', tier: 'falaise', createdAt: new Date(createdAt) }),
    state: 'opened',
    cards: [{ mountainId: 'Everest', rarity: 'legendary', isDuplicate: false, fragmentsGained: 0, expeditionsAwarded: 0 }],
  };

  // 250 messages plus récents, le message cible est en position 175 (bien au-delà des 50).
  const timeline: HistoryMessage[] = Array.from({ length: 250 }, (_, index) => ({
    id: `msg-${250 - index}`,
    authorId: index === 174 ? 'bot' : 'user',
    createdAt: createdAt + (250 - index) * 1_000,
    attachmentNames: index === 174 ? [publicationFileName(opening)] : [],
    text: '',
  }));

  let fetchedPages = 0;
  const fetchFrom = (items: HistoryMessage[]) => async (before: string | undefined, limit: number) => {
    fetchedPages++;
    const start = before ? items.findIndex(m => m.id === before) + 1 : 0;
    return items.slice(start, start + limit);
  };

  const found = await findExistingPublication(fetchFrom(timeline), opening, 'bot', { pageSize: 100, maxPages: 10 });
  assert.deepEqual(found, { status: 'found', messageId: 'msg-76' });
  assert.equal(fetchedPages, 2);

  // Absent confirmé dès qu’un message est antérieur à createdAt.
  const withoutMatch: HistoryMessage[] = [
    ...Array.from({ length: 120 }, (_, i) => ({
      id: `n-${i}`,
      authorId: 'user',
      createdAt: createdAt + (120 - i) * 1_000,
      attachmentNames: [],
      text: '',
    })),
    { id: 'old', authorId: 'user', createdAt: createdAt - 5_000, attachmentNames: [], text: '' },
  ];
  fetchedPages = 0;
  const absent = await findExistingPublication(fetchFrom(withoutMatch), opening, 'bot', { pageSize: 100, maxPages: 10 });
  assert.deepEqual(absent, { status: 'absent' });
  assert.equal(fetchedPages, 2);

  // Plus de messages que le plafond, tous plus récents que createdAt : uncertain (aucun renvoi aveugle).
  const flood: HistoryMessage[] = Array.from({ length: 350 }, (_, i) => ({
    id: `f-${i}`,
    authorId: 'user',
    createdAt: createdAt + (350 - i) * 1_000,
    attachmentNames: [],
    text: '',
  }));
  const uncertain = await findExistingPublication(fetchFrom(flood), opening, 'bot', { pageSize: 100, maxPages: 3 });
  assert.deepEqual(uncertain, { status: 'uncertain', scanned: 300 });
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

test('salon figé en base avant l’envoi : un crash pendant send garde le salon d’origine pour la reprise', async () => {
  const h = harness();
  const id = h.opened();
  h.onSend(async () => {
    assert.equal(h.records.get(id)!.publishChannelId, CHANNEL, 'le salon doit être persisté avant l’appel Discord');
    throw new Error('timeout');
  });

  await h.service.reveal(id);
  assert.equal(h.records.get(id)!.publishChannelId, CHANNEL);
});

test('ouverture inconnue ou pas encore tirée : rien n’est publié', async () => {
  const h = harness();
  h.records.set('en-cours', reservedRecord({ openingId: 'en-cours', userId: 'alice', guildId: 'g', requestId: 'r-x', tier: 'sentier', createdAt: new Date(h.clock.now()) }));

  assert.equal(await h.service.reveal('inconnue'), null);
  assert.equal(await h.service.reveal('en-cours'), null);
  assert.equal(h.sendCalls(), 0);
  assert.deepEqual(h.announced, []);
});

test('Components V2 sans message.attachments : le nom du strip est extrait de MediaGallery et distingue deux packs identiques', () => {
  const baseCards = [{ mountainId: 'Everest', rarity: 'legendary' as const, isDuplicate: false, fragmentsGained: 0, expeditionsAwarded: 0 }];
  const openingA: PackOpeningRecord = {
    ...reservedRecord({ openingId: 'aaaa1111bbbb2222cccc3333', userId: 'alice', guildId: 'g', requestId: 'r-a', tier: 'falaise', createdAt: new Date(1_000) }),
    state: 'opened',
    cards: baseCards,
  };
  const openingB: PackOpeningRecord = {
    ...reservedRecord({ openingId: 'dddd4444eeee5555ffff6666', userId: 'alice', guildId: 'g', requestId: 'r-b', tier: 'falaise', createdAt: new Date(1_500) }),
    state: 'opened',
    cards: baseCards,
  };

  const rawJson = JSON.parse(
    JSON.stringify(packPublication(openingA, true).toJSON()).replace(
      `attachment://${publicationFileName(openingA)}`,
      `https://cdn.discordapp.com/attachments/1/2/${publicationFileName(openingA)}?ex=abc&is=def`,
    ),
  );
  const message = extractHistoryMessage({
    id: '900000000000000001',
    authorId: 'bot',
    createdAt: 2_000,
    attachmentNames: [],
    componentsJson: [rawJson],
  });

  assert.deepEqual(message.attachmentNames, [publicationFileName(openingA)]);
  assert.equal(isPublicationOf(message, openingA, 'bot'), true);
  assert.equal(isPublicationOf(message, openingB, 'bot'), false);
});

test('repli sans image dans l’historique : la reprise d’un second pack identique ne réclame pas le message du premier', async () => {
  const baseCards = [{ mountainId: 'Everest', rarity: 'legendary' as const, isDuplicate: false, fragmentsGained: 0, expeditionsAwarded: 0 }];
  const openingA: PackOpeningRecord = {
    ...reservedRecord({ openingId: 'aaaa1111bbbb2222cccc3333', userId: 'alice', guildId: 'g', requestId: 'r-a', tier: 'falaise', createdAt: new Date(1_000) }),
    state: 'opened',
    cards: baseCards,
  };
  const openingB: PackOpeningRecord = {
    ...reservedRecord({ openingId: 'dddd4444eeee5555ffff6666', userId: 'alice', guildId: 'g', requestId: 'r-b', tier: 'falaise', createdAt: new Date(1_500) }),
    state: 'opened',
    cards: baseCards,
  };

  const history = [
    extractHistoryMessage({
      id: '900000000000000002',
      authorId: 'bot',
      createdAt: 2_000,
      attachmentNames: [],
      componentsJson: [packPublication(openingA, false).toJSON()],
    }),
  ];
  const fetchPage = async (before: string | undefined) => (before ? [] : history);

  assert.deepEqual(await findExistingPublication(fetchPage, openingA, 'bot'), { status: 'found', messageId: '900000000000000002' });
  assert.deepEqual(await findExistingPublication(fetchPage, openingB, 'bot'), { status: 'absent' });
});

test('recherche paginée : départage les snowflakes de la même milliseconde sans boucler', async () => {
  const createdAt = 1_000_000;
  const opening: PackOpeningRecord = {
    ...reservedRecord({ openingId: 'o-burst', userId: 'alice', guildId: 'g', requestId: 'r-burst', tier: 'falaise', createdAt: new Date(createdAt) }),
    state: 'opened',
    cards: [{ mountainId: 'Everest', rarity: 'legendary', isDuplicate: false, fragmentsGained: 0, expeditionsAwarded: 0 }],
  };

  const timeline: HistoryMessage[] = [
    { id: '200000000000000005', authorId: 'user', createdAt: createdAt + 100, attachmentNames: [], text: '' },
    { id: '200000000000000004', authorId: 'user', createdAt: createdAt + 100, attachmentNames: [], text: '' },
    { id: '200000000000000003', authorId: 'user', createdAt: createdAt + 100, attachmentNames: [], text: '' },
    { id: '200000000000000002', authorId: 'bot', createdAt: createdAt + 100, attachmentNames: [publicationFileName(opening)], text: '' },
  ];

  const found = await findExistingPublication(
    async (before, limit) => {
      const start = before ? timeline.findIndex(m => m.id === before) + 1 : 0;
      return timeline.slice(start, start + limit);
    },
    opening,
    'bot',
    { pageSize: 2, maxPages: 4 },
  );
  assert.deepEqual(found, { status: 'found', messageId: '200000000000000002' });
});

test('un pack ouvert depuis l’Activity n’est jamais publié dans le salon du panneau du Refuge', async () => {
  const guilds: string[] = [];
  const target = peakHuntersTargetResolver({
    load: async guildId => {
      guilds.push(guildId);
      const settings = { panelChannelId: 'salon-le-refuge', collectionChannelId: 'salon-le-refuge', activityChannelId: 'salon-activite', contextualButtonsEnabled: true };
      return { settings, panel: { channelId: 'salon-le-refuge' } };
    },
    fallbacks: { collectionChannelId: async () => 'salon-le-refuge', activityChannelId: async () => 'salon-commandes' },
  });
  const h = harness({ resolveChannel: async opening => (await target(opening.guildId)).channelId });
  const id = h.opened();

  assert.equal(await h.service.reveal(id), 'published');
  assert.deepEqual(guilds, ['g']);
  assert.deepEqual(h.posted.map(message => message.channelId), ['salon-activite']);
  assert.equal(h.records.get(id)!.publishChannelId, 'salon-activite');
});
