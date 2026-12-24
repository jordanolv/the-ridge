import type { PanelContent } from '../../../shared/discord/panel-messages';
import { ASCENSION_RECORDS_TOP_SIZE, type AscensionRecordsSource } from '../refuge-records.types';
import type { RefugeSettings } from '../refuge.types';
import { refugePanel } from './refuge-panel.view';
import { ascensionRecordsPanel } from './refuge-records.view';

export function refugePanelRenderer(records: AscensionRecordsSource) {
  return async (settings: RefugeSettings): Promise<PanelContent> => {
    const panel = refugePanel(settings);
    if (!settings.ascensionRecordsEnabled) return panel;
    return [panel, ascensionRecordsPanel(await records(ASCENSION_RECORDS_TOP_SIZE))];
  };
}
