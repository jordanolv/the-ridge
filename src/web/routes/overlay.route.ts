import { Router, Request, Response } from 'express';
import { overlayViewer, requireAdmin, requireOverlayViewer, signOverlayToken } from '../auth';
import type { BotClient } from '../../bot/client';
import type { OverlayCards, VoiceCount, VoicePresence } from '../../features/overlay/overlay.types';
import type { OverlayMemberIdentity, OverlayMemberSessions, OverlaySessionEnd } from '../../features/overlay/overlay-member.types';
import { cachedFor } from '../../features/overlay/services/cached-for';
import { OverlayAvatars } from '../../features/overlay/services/overlay-avatars';
import { downloadDiscordAvatar } from '../../features/overlay/services/overlay-avatars.discord';
import { VoicePresenceHub } from '../../features/overlay/services/voice-presence.hub';
import { createVoicePresenceHub } from '../../features/overlay/services/voice-presence.runtime';
import { createOverlayCardsSource } from './overlay-cards.source';

export interface OverlayStreamLimits {
  pingMs: number;
  lifetimeMs: number;
  maxStreams: number;
  maxStreamsPerMember: number;
}

const STREAM_LIMITS: OverlayStreamLimits = {
  pingMs: 25_000,
  lifetimeMs: 30 * 60_000,
  maxStreams: 100,
  maxStreamsPerMember: 4,
};

const RECONNECT_HINT_MS = 5_000;
const CARDS_TTL_MS = 30_000;
const AVATAR_MAX_AGE_S = 3_600;

export interface OverlayRouteDeps {
  avatars: OverlayAvatars;
  hub: VoicePresenceHub;
  cards: () => Promise<OverlayCards>;
  limits: OverlayStreamLimits;
}

type StreamView = 'count' | 'full';

function streamView(value: unknown): StreamView {
  return value === 'count' ? 'count' : 'full';
}

const endsSession = (member: OverlayMemberIdentity, ended: OverlaySessionEnd) =>
  'sessionId' in ended ? ended.sessionId === member.sessionId : ended.discordId === member.discordId;

export default function overlayRoute(client: BotClient, members: OverlayMemberSessions, deps: Partial<OverlayRouteDeps> = {}): Router {
  const avatars = deps.avatars ?? new OverlayAvatars(downloadDiscordAvatar);
  const hub = deps.hub ?? createVoicePresenceHub(client, avatars);
  const cards = deps.cards ?? cachedFor(CARDS_TTL_MS, createOverlayCardsSource(client, avatars));
  const limits = deps.limits ?? STREAM_LIMITS;
  const requireOverlayReader = requireOverlayViewer(members);
  const memberStreams = new Map<string, number>();
  const router = Router();

  router.post('/api/admin/overlay/token', requireAdmin, (_req: Request, res: Response): void => {
    res.json(signOverlayToken());
  });

  router.get('/api/overlay/voice', requireOverlayReader, (_req: Request, res: Response): void => {
    res.set('Cache-Control', 'no-store').json(hub.current());
  });

  router.get('/api/overlay/cards', requireOverlayReader, async (_req: Request, res: Response): Promise<void> => {
    try {
      res.set('Cache-Control', 'no-store').json(await cards());
    } catch {
      res.status(503).json({ error: 'Cartes overlay indisponibles' });
    }
  });

  router.get('/api/overlay/avatar/:key', requireOverlayReader, async (req: Request, res: Response): Promise<void> => {
    const image = await avatars.image(String(req.params.key));
    if (!image) {
      res.status(404).end();
      return;
    }
    res.set({ 'Content-Type': 'image/png', 'Cache-Control': `private, max-age=${AVATAR_MAX_AGE_S}` }).send(image);
  });

  router.get('/api/overlay/voice/stream', requireOverlayReader, (req: Request, res: Response): void => {
    const member = overlayViewer(res);
    const opened = member ? (memberStreams.get(member.discordId) ?? 0) : 0;
    if (hub.subscriberCount >= limits.maxStreams || opened >= limits.maxStreamsPerMember) {
      res.status(503).json({ error: 'Trop de connexions overlay ouvertes' });
      return;
    }
    const view = streamView(req.query.view);
    if (member) memberStreams.set(member.discordId, opened + 1);

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    res.write(`retry: ${RECONNECT_HINT_MS}\n\n`);

    let lastTotal: number | null = null;
    const send = (presence: VoicePresence) => {
      if (view === 'count' && presence.total === lastTotal) return;
      lastTotal = presence.total;
      const payload: VoicePresence | VoiceCount = view === 'count' ? { total: presence.total, updatedAt: presence.updatedAt } : presence;
      res.write(`event: presence\ndata: ${JSON.stringify(payload)}\n\n`);
    };
    send(hub.current());
    const unsubscribe = hub.subscribe(send);
    const ping = setInterval(() => res.write(': ping\n\n'), limits.pingMs);
    const untilExpiry = member ? member.expiresAt.getTime() - Date.now() : Infinity;
    const lifetime = setTimeout(() => res.end(), Math.max(0, Math.min(limits.lifetimeMs, untilExpiry)));
    const stopWatching = member
      ? members.onSessionEnded(ended => {
          if (endsSession(member, ended)) res.end();
        })
      : () => undefined;
    if (member && members.isEnded(member)) res.end();

    res.on('close', () => {
      unsubscribe();
      stopWatching();
      clearInterval(ping);
      clearTimeout(lifetime);
      if (!member) return;
      const left = (memberStreams.get(member.discordId) ?? 1) - 1;
      if (left > 0) memberStreams.set(member.discordId, left);
      else memberStreams.delete(member.discordId);
    });
  });

  return router;
}
