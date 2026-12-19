import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { BotEventBus } from '../../../shared/events/bot-event-bus';
import type { LiveServerMessage, PackShow } from '../activity.types';
import { fakeActivityClient, GUILD, SECRET, stubDiscordIdentity, VOICE } from '../testing/activity-fakes';
import { ActivityLiveService, LIVE_PATH } from './activity-live.service';

stubDiscordIdentity();

interface Connection {
  messages: LiveServerMessage[];
  closed: Promise<number>;
  next: (type: LiveServerMessage['type']) => Promise<LiveServerMessage>;
  socket: WebSocket;
}

async function connect(port: number, token: string, instanceId: string, channelId = VOICE): Promise<Connection> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}${LIVE_PATH}`);
  const messages: LiveServerMessage[] = [];
  const waiters: { type: string; resolve: (message: LiveServerMessage) => void }[] = [];
  socket.on('message', data => {
    const message = JSON.parse(data.toString()) as LiveServerMessage;
    messages.push(message);
    for (const waiter of waiters.filter(w => w.type === message.type)) {
      waiters.splice(waiters.indexOf(waiter), 1);
      waiter.resolve(message);
    }
  });
  const closed = new Promise<number>(resolve => socket.on('close', code => resolve(code)));
  await new Promise(resolve => socket.once('open', resolve));
  socket.send(JSON.stringify({ type: 'join', token, instanceId, guildId: GUILD, channelId }));
  const next = (type: LiveServerMessage['type']) => {
    const seen = messages.find(message => message.type === type);
    return seen ? Promise.resolve(seen) : new Promise<LiveServerMessage>(resolve => waiters.push({ type, resolve }));
  };
  return { messages, closed, next, socket };
}

test('le direct refuse un membre hors de l’instance et ne prévient que l’Activity du bon membre, dans le bon salon', async () => {
  const server = http.createServer();
  ActivityLiveService.attach(server, fakeActivityClient);
  server.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;

  const alice = await connect(port, 'jeton-alice', 'i-voc');
  const bob = await connect(port, 'jeton-bob', 'i-voc');
  await Promise.all([alice.next('welcome'), bob.next('welcome')]);

  const intruder = await connect(port, 'jeton-eve', 'i-secret', SECRET);
  assert.equal(await intruder.closed, 4003);

  assert.equal(ActivityLiveService.notifyLaunch('alice', { guildId: GUILD, channelId: SECRET }), false);
  assert.equal(ActivityLiveService.notifyLaunch('eve', { guildId: GUILD, channelId: VOICE }), false);
  assert.equal(ActivityLiveService.notifyLaunch('alice', { guildId: GUILD, channelId: VOICE }), true);
  await alice.next('launch');
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.ok(!bob.messages.some(message => message.type === 'launch'));

  alice.socket.close();
  bob.socket.close();
  await Promise.all([alice.closed, bob.closed]);
  server.close();
});

const pause = (ms = 50) => new Promise(resolve => setTimeout(resolve, ms));

test('une ouverture ne part que vers les écrans de son auteur ; le fil ne la montre qu’une fois révélée', async () => {
  const server = http.createServer();
  ActivityLiveService.attach(server, fakeActivityClient);
  server.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;

  const alice = await connect(port, 'jeton-alice', 'i-voc');
  const bob = await connect(port, 'jeton-bob', 'i-voc');
  await Promise.all([alice.next('welcome'), bob.next('welcome')]);

  const show: Omit<PackShow, 'startsAt' | 'speed' | 'paceAnchor'> = {
    id: 'ouverture-alice',
    opener: { id: 'alice', username: 'alice', displayName: 'Alice' },
    tier: 'sommet',
    tierLabel: 'Sommet',
    tierColor: '#9b59b6',
    cards: [],
    skippedAt: null,
  };
  ActivityLiveService.schedule('i-voc', show);
  const received = (await alice.next('shows')) as Extract<LiveServerMessage, { type: 'shows' }>;
  assert.deepEqual(received.shows.map(s => s.id), ['ouverture-alice']);

  bob.socket.send(JSON.stringify({ type: 'speed', showId: 'ouverture-alice', speed: 4 }));
  const late = await connect(port, 'jeton-eve', 'i-voc');
  const welcome = (await late.next('welcome')) as Extract<LiveServerMessage, { type: 'welcome' }>;
  await pause();
  assert.ok(!bob.messages.some(message => message.type === 'shows'));
  assert.deepEqual(welcome.shows, []);

  const event = { userId: 'alice', tier: 'sommet' as const, origin: 'activity' as const, cards: [{ mountain: { id: 'Everest', mountainLabel: 'Everest' }, rarity: 'legendary' as const, isDuplicate: false }] };
  BotEventBus.emit('peak-hunters:pack:opened', event);
  await pause();
  assert.ok(!bob.messages.some(message => message.type === 'feed'));

  await ActivityLiveService.announce(event);
  const feed = (await bob.next('feed')) as Extract<LiveServerMessage, { type: 'feed' }>;
  assert.equal(feed.entry.best.label, 'Everest');

  for (const connection of [alice, bob, late]) connection.socket.close();
  await Promise.all([alice.closed, bob.closed, late.closed]);
  server.close();
});

test('une ouverture rejouée après la perte de la salle y est réinscrite : « Passer » reste pris en compte', async () => {
  const server = http.createServer();
  ActivityLiveService.attach(server, fakeActivityClient);
  server.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;

  const alice = await connect(port, 'jeton-alice', 'i-rejeu');
  await alice.next('welcome');
  const show: Omit<PackShow, 'startsAt' | 'speed' | 'paceAnchor'> = {
    id: 'rejouee',
    opener: { id: 'alice', username: 'alice', displayName: 'Alice' },
    tier: 'sentier',
    tierLabel: 'Sentier',
    tierColor: '#e67e22',
    cards: [],
    skippedAt: null,
  };

  const replayed = ActivityLiveService.replay('i-rejeu', show, false);
  await alice.next('shows');
  assert.equal(ActivityLiveService.replay('i-rejeu', show, false), replayed);
  assert.equal(ActivityLiveService.schedule('i-rejeu', show), replayed);
  const showsUpdates = alice.messages.filter((m): m is Extract<LiveServerMessage, { type: 'shows' }> => m.type === 'shows');
  assert.deepEqual(showsUpdates.at(-1)!.shows.map(s => s.id), ['rejouee']);

  await pause(800);
  alice.socket.send(JSON.stringify({ type: 'skip', showId: 'rejouee' }));
  await pause();
  const updates = alice.messages.filter((m): m is Extract<LiveServerMessage, { type: 'shows' }> => m.type === 'shows');
  assert.notEqual(updates.at(-1)!.shows[0].skippedAt, null);

  const queued = ActivityLiveService.schedule('i-rejeu', { ...show, id: 'suivante' });
  assert.ok(ActivityLiveService.revealBound('i-rejeu', queued) > ActivityLiveService.revealBound(null, queued));

  alice.socket.close();
  await alice.closed;
  server.close();
});
