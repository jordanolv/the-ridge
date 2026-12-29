import { HUB_ACTIVITY_CHANGED } from '../../../shared/games/games-hub-signal';
import type { BotEventBus } from '../../../shared/events/bot-event-bus';
import type { DebouncedTask } from '../../../shared/utils/debounced-task';

/** Un rafraîchissement par minute au plus : des signaux rapprochés (jeux, records) ne rééditent le message qu'une fois. */
export const PANEL_REFRESH_DELAY_MS = 60_000;

export function watchGamesProgram(bus: Pick<typeof BotEventBus, 'on'>, refresh: Pick<DebouncedTask, 'trigger'>): void {
  bus.on(HUB_ACTIVITY_CHANGED, () => void refresh.trigger());
}
