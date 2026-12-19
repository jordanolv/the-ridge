import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import type { LiveServerMessage } from '../activity.types';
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
