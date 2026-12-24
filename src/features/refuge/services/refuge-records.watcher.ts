import type { AscensionRecordImprovedEvent } from '../../../shared/ascension/ascension-events';
import type { BotEventBus } from '../../../shared/events/bot-event-bus';
import type { DebouncedTask } from '../../../shared/utils/debounced-task';
import { ASCENSION_RECORDS_TOP_SIZE } from '../refuge-records.types';

export const RECORDS_REFRESH_DELAY_MS = 30_000;

export const changesRecordsBoard = (event: AscensionRecordImprovedEvent) => event.rank <= ASCENSION_RECORDS_TOP_SIZE;

export function watchAscensionRecords(bus: Pick<typeof BotEventBus, 'on'>, refresh: Pick<DebouncedTask, 'trigger'>): void {
  bus.on('ascension:record:improved', event => {
    if (changesRecordsBoard(event)) void refresh.trigger();
  });
}
