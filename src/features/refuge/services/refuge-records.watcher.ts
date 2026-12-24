import type { AscensionRunFinishedEvent } from '../../../shared/ascension/ascension-events';
import type { BotEventBus } from '../../../shared/events/bot-event-bus';
import type { DebouncedTask } from '../../../shared/utils/debounced-task';
import { ASCENSION_RECORDS_TOP_SIZE } from '../refuge-records.types';

export const RECORDS_REFRESH_DELAY_MS = 30_000;

export const mayChangeRecordsBoard = (event: AscensionRunFinishedEvent) => event.rank <= ASCENSION_RECORDS_TOP_SIZE;

export function watchAscensionRecords(bus: Pick<typeof BotEventBus, 'on'>, refresh: Pick<DebouncedTask, 'trigger'>): void {
  bus.on('ascension:run:finished', event => {
    if (mayChangeRecordsBoard(event)) void refresh.trigger();
  });
}

export function retryingOnce(sync: () => Promise<boolean>, scheduleRetry: () => void): () => Promise<void> {
  let retried = false;
  return async () => {
    const ok = await sync();
    if (ok || retried) {
      retried = false;
      return;
    }
    retried = true;
    scheduleRetry();
  };
}
