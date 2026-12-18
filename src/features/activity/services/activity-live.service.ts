import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import type { BotClient } from '../../../bot/client';
import { BotEventBus } from '../../../shared/events/bot-event-bus';
import { EXPEDITION_TIER_CONFIG, RARITY_CONFIG } from '../../peak-hunters/constants/peak-hunters.constants';
import type { PackOpenedEvent } from '../../peak-hunters/types/peak-hunters.types';
import { REACTIONS, SHOW_SPEEDS, type ActivityUser, type FeedEntry, type LiveClientMessage, type LiveServerMessage, type PackShow, type ShowSpeed } from '../activity.types';
import { revealOffset, SHOW_TIMING, segmentAt, showEnd, withSpeed } from '../pack-show.timeline';
import { ActivityAuthService } from './activity-auth.service';
import { resolveActivityContextWith } from './activity-context.runtime';
import type { ActivityScope } from './launch-intents';
import { hexColor } from './hex-color';

export const LIVE_PATH = '/api/activity/live';

const JOIN_TIMEOUT_MS = 10_000;
const HEARTBEAT_MS = 30_000;
const REACTION_COOLDOWN_MS = 250;
/** Laisse le temps à tous les écrans de recevoir l'ouverture avant qu'elle commence. */
const SHOW_LEAD_MS = 700;
const FEED_SIZE = 15;
const RARITY_RANK = ['common', 'rare', 'epic', 'legendary'];

interface Member {
  ws: WebSocket;
  user: ActivityUser;
  scope: ActivityScope;
  alive: boolean;
  lastReactionAt: number;
}

interface Room {
  members: Set<Member>;
  shows: PackShow[];
  /** La vitesse choisie par chaque joueur, reprise pour ses packs suivants. */
  speeds: Map<string, ShowSpeed>;
}

/** Une salle par Activity lancée (`instanceId` du SDK) : les joueurs d'un même salon vocal. */
const rooms = new Map<string, Room>();
const feed: FeedEntry[] = [];
let liveClient: BotClient | null = null;

function send(ws: WebSocket, message: LiveServerMessage): boolean {
  if (ws.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify(message));
  return true;
}

function broadcast(room: Room, message: LiveServerMessage): void {
  for (const member of room.members) send(member.ws, message);
}

function participants(room: Room): ActivityUser[] {
  const byId = new Map<string, ActivityUser>();
  for (const member of room.members) byId.set(member.user.id, member.user);
  return [...byId.values()];
}

function pendingShows(room: Room): PackShow[] {
  const now = Date.now();
  room.shows = room.shows.filter(show => showEnd(show) > now);
  return room.shows;
}

const showsOf = (room: Room, openerId: string) => pendingShows(room).filter(show => show.opener.id === openerId);

function sendShowsToOpener(room: Room, openerId: string): void {
  const shows = showsOf(room, openerId);
  for (const member of room.members) if (member.user.id === openerId) send(member.ws, { type: 'shows', shows });
}

function reschedule(room: Room, openerId: string): void {
  let cursor = Date.now() + SHOW_LEAD_MS;
  for (const show of showsOf(room, openerId)) {
    if (show.startsAt > Date.now()) show.startsAt = Math.max(cursor, Date.now() + SHOW_LEAD_MS);
    cursor = showEnd(show);
  }
}

function parse(data: RawData): LiveClientMessage | null {
  try {
    return JSON.parse(data.toString()) as LiveClientMessage;
  } catch {
    return null;
  }
}

function handleMessage(room: Room, member: Member, message: LiveClientMessage): void {
  if (message.type === 'react' && REACTIONS.includes(message.emoji)) {
    const now = Date.now();
    if (now - member.lastReactionAt < REACTION_COOLDOWN_MS) return;
    member.lastReactionAt = now;
    broadcast(room, { type: 'reaction', reaction: { id: randomUUID(), user: member.user, emoji: message.emoji } });
    return;
  }

  if (message.type === 'skip' || message.type === 'speed') {
    const now = Date.now();
    const show = pendingShows(room).find(s => s.id === message.showId);
    if (!show || show.opener.id !== member.user.id || show.skippedAt !== null || show.startsAt > now) return;
    if (segmentAt(show, now)?.segment.kind === 'summary') return;

    if (message.type === 'skip') show.skippedAt = now;
    else if (SHOW_SPEEDS.includes(message.speed)) {
      Object.assign(show, withSpeed(show, message.speed, now));
      for (const queued of showsOf(room, member.user.id)) if (queued.startsAt > now) queued.speed = message.speed;
      room.speeds.set(member.user.id, message.speed);
    } else return;

    reschedule(room, member.user.id);
    sendShowsToOpener(room, member.user.id);
  }
}

function join(ws: WebSocket, user: ActivityUser, scope: ActivityScope, instanceId: string): void {
  const room = rooms.get(instanceId) ?? { members: new Set(), shows: [], speeds: new Map() };
  rooms.set(instanceId, room);

  const member: Member = { ws, user, scope, alive: true, lastReactionAt: 0 };
  room.members.add(member);
  send(ws, { type: 'welcome', serverNow: Date.now(), participants: participants(room), shows: showsOf(room, user.id), feed });
  broadcast(room, { type: 'participants', participants: participants(room) });

  ws.on('pong', () => (member.alive = true));
  ws.on('message', data => {
    const message = parse(data);
    if (message) handleMessage(room, member, message);
  });
  ws.on('close', () => {
    room.members.delete(member);
    if (room.members.size === 0) rooms.delete(instanceId);
    else broadcast(room, { type: 'participants', participants: participants(room) });
  });
}

/** Le premier message porte le jeton Discord : un navigateur ne peut pas ajouter d'en-tête à un WebSocket. */
function accept(client: BotClient, ws: WebSocket): void {
  const timeout = setTimeout(() => ws.close(4001, 'join attendu'), JOIN_TIMEOUT_MS);

  ws.once('message', async data => {
    clearTimeout(timeout);
    const message = parse(data);
    if (message?.type !== 'join' || typeof message.instanceId !== 'string') return ws.close(4001, 'join attendu');

    const user = await ActivityAuthService.identify(message.token).catch(() => null);
    if (!user) return ws.close(4003, 'session invalide');
    const context = await resolveActivityContextWith(client, user.id, message);
    if (context.status !== 'ok') return ws.close(4003, 'salon refusé');
    if (ws.readyState !== WebSocket.OPEN) return;
    join(ws, user, context.scope, message.instanceId);
  });
}

async function toFeedEntry(client: BotClient, event: PackOpenedEvent): Promise<FeedEntry> {
  const discordUser = await client.users.fetch(event.userId).catch(() => null);
  const best = event.cards.reduce((a, b) => (RARITY_RANK.indexOf(b.rarity) > RARITY_RANK.indexOf(a.rarity) ? b : a));
  return {
    id: randomUUID(),
    at: Date.now(),
    user: {
      id: event.userId,
      username: discordUser?.username ?? 'inconnu',
      displayName: discordUser?.globalName ?? discordUser?.username ?? 'Un grimpeur',
    },
    tierLabel: EXPEDITION_TIER_CONFIG[event.tier].label,
    tierColor: hexColor(EXPEDITION_TIER_CONFIG[event.tier].color),
    best: { label: best.mountain.mountainLabel, rarityLabel: RARITY_CONFIG[best.rarity].label, color: hexColor(RARITY_CONFIG[best.rarity].color) },
    fresh: event.cards.filter(card => !card.isDuplicate).length,
    cards: event.cards.length,
  };
}

export class ActivityLiveService {
  static attach(server: Server, client: BotClient): void {
    const wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (request, socket, head) => {
      if (new URL(request.url ?? '/', 'http://localhost').pathname !== LIVE_PATH) return socket.destroy();
      wss.handleUpgrade(request, socket, head, ws => accept(client, ws));
    });

    setInterval(() => {
      for (const room of rooms.values()) {
        for (const member of room.members) {
          if (!member.alive) member.ws.terminate();
          member.alive = false;
          member.ws.ping();
        }
      }
    }, HEARTBEAT_MS).unref();

    liveClient = client;
    BotEventBus.on('peak-hunters:pack:opened', event => {
      if (event.origin !== 'activity') void ActivityLiveService.announce(event);
    });
  }

  /** Celles de l'Activity n'arrivent au fil qu'une fois révélées à leur auteur. */
  static async announce(event: PackOpenedEvent): Promise<void> {
    if (!liveClient || event.cards.length === 0) return;
    const entry = await toFeedEntry(liveClient, event);
    feed.unshift(entry);
    feed.length = Math.min(feed.length, FEED_SIZE);
    for (const room of rooms.values()) broadcast(room, { type: 'feed', entry });
  }

  static notifyLaunch(userId: string, scope: ActivityScope): boolean {
    let notified = false;
    for (const room of rooms.values()) {
      for (const member of room.members) {
        if (member.user.id !== userId || member.scope.guildId !== scope.guildId || member.scope.channelId !== scope.channelId) continue;
        if (send(member.ws, { type: 'launch' })) notified = true;
      }
    }
    return notified;
  }

  /**
   * Place l'ouverture à la suite de celles du même joueur et l'envoie à ses seuls écrans. Un pack
   * ouvert depuis le récap du précédent part tout de suite, le récap s'efface. Hors salle (joueur pas
   * connecté au direct), elle part tout de suite. `revealed` : déjà vue, elle s'ouvre sur le récap.
   */
  static schedule(instanceId: string | null, show: Omit<PackShow, 'startsAt' | 'speed' | 'paceAnchor'>, revealed = false): PackShow {
    const room = instanceId ? rooms.get(instanceId) : undefined;
    const inRoom = room && [...room.members].some(member => member.user.id === show.opener.id);
    if (!room || !inRoom) {
      const startsAt = Date.now() + SHOW_LEAD_MS;
      return { ...show, startsAt, skippedAt: revealed ? startsAt : show.skippedAt, speed: 1, paceAnchor: null };
    }

    const queue = showsOf(room, show.opener.id);
    const previous = queue[queue.length - 1];
    const previousOnSummary = previous && segmentAt(previous, Date.now())?.segment.kind === 'summary';
    const previousEnd = previous && !previousOnSummary ? showEnd(previous) : 0;
    const startsAt = Math.max(Date.now() + SHOW_LEAD_MS, previousEnd);
    const scheduled: PackShow = {
      ...show,
      startsAt,
      skippedAt: revealed ? startsAt : show.skippedAt,
      speed: room.speeds.get(show.opener.id) ?? 1,
      paceAnchor: null,
    };
    room.shows.push(scheduled);
    sendShowsToOpener(room, show.opener.id);
    return scheduled;
  }

  /** Une demande d'ouverture rejouée : la même mise en scène si elle tourne encore, sinon une nouvelle, sur le récap si elle a déjà été vue. */
  static replay(instanceId: string | null, show: Omit<PackShow, 'startsAt' | 'speed' | 'paceAnchor'>, alreadyRevealed: boolean): PackShow {
    const room = instanceId ? rooms.get(instanceId) : undefined;
    const running = room && pendingShows(room).find(candidate => candidate.id === show.id && candidate.opener.id === show.opener.id);
    return running || this.schedule(instanceId, show, alreadyRevealed);
  }

  /**
   * Au plus tard, l'instant où le récap de cette ouverture commence : chaque ouverture de la file
   * jouée en entier à vitesse normale, quels que soient les changements de vitesse à venir.
   */
  static revealBound(instanceId: string | null, show: PackShow): number {
    const room = instanceId ? rooms.get(instanceId) : undefined;
    let bound = Date.now() + SHOW_LEAD_MS;
    for (const queued of room ? showsOf(room, show.opener.id) : []) {
      if (queued.id === show.id) break;
      bound += revealOffset(queued.cards.length) + SHOW_TIMING.summary;
    }
    return bound + revealOffset(show.cards.length);
  }
}
