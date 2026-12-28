import { HUB_ACTIVITY_CHANGED } from '../../../shared/games/games-hub-signal';
import type { BotEventBus } from '../../../shared/events/bot-event-bus';
import type { DebouncedTask } from '../../../shared/utils/debounced-task';

/** Un rafraîchissement par minute au plus : les comptes de la Veillée bougent sans cesse, le message ne doit pas suivre chaque clic. */
export const PANEL_REFRESH_DELAY_MS = 60_000;

export interface VoiceMove {
  bot: boolean;
  fromChannelId: string | null;
  toChannelId: string | null;
}

export const movesCampfire = (move: VoiceMove) => !move.bot && move.fromChannelId !== move.toChannelId;

export function watchGamesProgram(bus: Pick<typeof BotEventBus, 'on'>, refresh: Pick<DebouncedTask, 'trigger'>): void {
  bus.on(HUB_ACTIVITY_CHANGED, () => void refresh.trigger());
}
