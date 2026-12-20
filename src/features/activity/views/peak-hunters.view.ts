import { defineActivityView } from '../activity-views';

export const PEAK_HUNTERS_VIEW_ID = 'peak-hunters';
export const PEAK_HUNTERS_SECTIONS = ['packs', 'expeditions', 'collection'] as const;
export type PeakHuntersSection = (typeof PEAK_HUNTERS_SECTIONS)[number];

export const peakHuntersSection = (section: string | undefined): PeakHuntersSection =>
  PEAK_HUNTERS_SECTIONS.find(candidate => candidate === section) ?? 'packs';

export default defineActivityView({
  id: PEAK_HUNTERS_VIEW_ID,
  label: 'Peak Hunters',
  emoji: '🏔️',
  order: 10,
  params: ['section', 'user'],
  aliases: {
    packs: { section: 'packs' },
    expeditions: { section: 'expeditions' },
    collection: { section: 'collection' },
  },
});
