import { bannerFile } from '../../../../shared/discord/banners';
import { toComponents, toFiles } from '../../../../shared/discord/panel-messages';
import { defaultRefugeSettings } from '../../../../features/refuge/services/refuge-config.rules';
import { refugePanelRenderer } from '../../../../features/refuge/services/refuge-panel.render';
import { defineDiscordPreview } from '../discord-preview';
import { CAMPFIRE_CHANNEL, ROPE_CHANNEL } from '../samples';

const HOUR = 3_600_000;

export default defineDiscordPreview({
  id: 'refuge',
  label: 'Le Refuge',
  location: 'Salon du panneau du Refuge',
  trigger: 'Panneau permanent, édité en place',
  banner: 'refuge',
  build: async ({ now }) => {
    const render = refugePanelRenderer({
      now: () => now,
      banner: async () => bannerFile('refuge'),
      canAttachFiles: () => true,
      onError: (_block, error) => {
        throw error;
      },
      program: async () => [
        { emoji: '🎯', title: 'Bingo', detail: null, startsAt: new Date(now.getTime() - HOUR / 2), live: true },
        { emoji: '❓', title: 'Quiz du jour', detail: 'réponses à 22h', startsAt: new Date(now.getTime() + HOUR), live: false },
        { emoji: '🎉', title: 'Soirée Among Us', detail: 'Among Us', startsAt: new Date(now.getTime() + 8 * HOUR), live: false },
      ],
      campfire: () => ({ channels: [{ id: CAMPFIRE_CHANNEL, humans: 3 }, { id: ROPE_CHANNEL, humans: 1 }] }),
      records: async () => [
        {
          name: 'Le Mélèze',
          difficulty: 'Facile',
          top: [
            { rank: 1, displayName: 'Lyra', characterName: 'Guide', time: '1:12.40', achievedAt: new Date(now.getTime() - 26 * HOUR) },
            { rank: 2, displayName: 'Sherpa_Max', characterName: 'Alpiniste', time: '1:15.02', achievedAt: null },
          ],
        },
      ],
    });
    const panel = await render({ ...defaultRefugeSettings(), panelChannelId: 'apercu' }, 'apercu');
    return [{ components: toComponents(panel), files: toFiles(panel) }];
  },
});
