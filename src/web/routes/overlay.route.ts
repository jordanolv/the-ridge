import { Router, Request, Response } from 'express';
import { requireAdmin, requireOverlayReader, signOverlayToken } from '../auth';
import type { BotClient } from '../../bot/client';
import type { VoiceCount, VoicePresence } from '../../features/overlay/overlay.types';
import { VoicePresenceHub } from '../../features/overlay/services/voice-presence.hub';
import { createVoicePresenceHub } from '../../features/overlay/services/voice-presence.runtime';

export interface OverlayStreamLimits {
  pingMs: number;
  lifetimeMs: number;
  maxStreams: number;
}

const STREAM_LIMITS: OverlayStreamLimits = {
  pingMs: 25_000,
  lifetimeMs: 30 * 60_000,
  maxStreams: 20,
};

const RECONNECT_HINT_MS = 5_000;

type StreamView = 'count' | 'full';

function streamView(value: unknown): StreamView {
  return value === 'count' ? 'count' : 'full';
}

export default function overlayRoute(
  client: BotClient,
  hub: VoicePresenceHub = createVoicePresenceHub(client),
  limits: OverlayStreamLimits = STREAM_LIMITS,
): Router {
  const router = Router();

  router.post('/api/admin/overlay/token', requireAdmin, (_req: Request, res: Response): void => {
    res.json(signOverlayToken());
  });

  router.get('/api/overlay/voice', requireOverlayReader, (_req: Request, res: Response): void => {
    res.set('Cache-Control', 'no-store').json(hub.current());
  });

  router.get('/api/overlay/voice/stream', requireOverlayReader, (req: Request, res: Response): void => {
    if (hub.subscriberCount >= limits.maxStreams) {
      res.status(503).json({ error: 'Trop de connexions overlay ouvertes' });
      return;
    }
    const view = streamView(req.query.view);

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
    const lifetime = setTimeout(() => res.end(), limits.lifetimeMs);

    res.on('close', () => {
      unsubscribe();
      clearInterval(ping);
      clearTimeout(lifetime);
    });
  });

  return router;
}
