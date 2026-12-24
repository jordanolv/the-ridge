import type { PanelContent } from '../../../shared/discord/panel-messages';
import { ASCENSION_RECORDS_TOP_SIZE, type AscensionCourseRecords, type AscensionRecordsSource } from '../refuge-records.types';
import type { RefugeSettings } from '../refuge.types';
import { refugePanel } from './refuge-panel.view';
import { ascensionRecordsPanel } from './refuge-records.view';

async function readRecords(records: AscensionRecordsSource, onRecordsError: (error: unknown) => void): Promise<AscensionCourseRecords[] | null> {
  try {
    return await records(ASCENSION_RECORDS_TOP_SIZE);
  } catch (error) {
    onRecordsError(error);
    return null;
  }
}

export function refugePanelRenderer(records: AscensionRecordsSource, onRecordsError: (error: unknown) => void) {
  return async (settings: RefugeSettings): Promise<PanelContent> => {
    const panel = refugePanel(settings);
    if (!settings.ascensionRecordsEnabled) return panel;
    const board = await readRecords(records, onRecordsError);
    return board ? [panel, ascensionRecordsPanel(board)] : panel;
  };
}
