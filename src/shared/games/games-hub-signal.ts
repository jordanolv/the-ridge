import { BotEventBus } from '../events/bot-event-bus';

export const HUB_ACTIVITY_CHANGED = 'games-hub:activity:changed';

declare module '../events/bot-event-bus' {
  interface BotEventMap {
    'games-hub:activity:changed': Record<string, never>;
  }
}

export function signalHubActivityChanged(): void {
  BotEventBus.emit(HUB_ACTIVITY_CHANGED, {});
}
