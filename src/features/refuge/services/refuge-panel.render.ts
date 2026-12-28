import type { ContainerBuilder } from 'discord.js';
import type { PanelContent } from '../../../shared/discord/panel-messages';
import { ASCENSION_RECORDS_TOP_SIZE, type AscensionRecordsSource } from '../refuge-records.types';
import type { RefugeBannerSource, RefugeCampfireSource, RefugeProgramSource } from '../refuge-scene.types';
import type { RefugeSettings } from '../refuge.types';
import { refugePanel } from './refuge-panel.view';
import { ascensionRecordsPanel } from './refuge-records.view';

export type RefugePanelBlock = 'records' | 'program' | 'campfire' | 'banner';

export interface RefugePanelSources {
  records: AscensionRecordsSource;
  program: RefugeProgramSource;
  campfire: RefugeCampfireSource;
  banner: RefugeBannerSource;
  canAttachFiles: (guildId: string, channelId: string) => boolean;
  onError: (block: RefugePanelBlock, error: unknown) => void;
  now?: () => Date;
}

export type RefugePanelRender = (settings: RefugeSettings, guildId: string) => Promise<PanelContent>;

export function refugePanelRenderer(sources: RefugePanelSources): RefugePanelRender {
  const attempt = async <T>(block: RefugePanelBlock, read: () => T | Promise<T>): Promise<T | null> => {
    try {
      return await read();
    } catch (error) {
      sources.onError(block, error);
      return null;
    }
  };

  return async (settings, guildId) => {
    const now = sources.now?.() ?? new Date();
    const channelId = settings.panelChannelId;
    const withBanner = Boolean(channelId && sources.canAttachFiles(guildId, channelId));
    const [banner, program, campfire, board] = await Promise.all([
      withBanner ? attempt('banner', sources.banner) : null,
      attempt('program', () => sources.program(guildId, now)),
      attempt('campfire', () => sources.campfire(guildId)),
      settings.ascensionRecordsEnabled ? attempt('records', () => sources.records(ASCENSION_RECORDS_TOP_SIZE)) : null,
    ]);
    const panel = refugePanel(settings, undefined, { now, bannerName: banner?.name ?? null, program, campfire });
    const containers: ContainerBuilder[] = board ? [panel, ascensionRecordsPanel(board)] : [panel];
    return banner ? { containers, files: [banner] } : containers;
  };
}
