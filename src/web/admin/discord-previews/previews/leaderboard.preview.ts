import { LEADERBOARD_TYPE, renderLeaderboardCard, type LeaderboardEntry } from '../../../../features/stats/services/leaderboard.view';
import { bannerFile } from '../../../../shared/discord/banners';
import { defineDiscordPreview } from '../discord-preview';
import { CORDEE, LYRA, MAX, NEVE } from '../samples';

const SAMPLE_ENTRIES: LeaderboardEntry[] = [
  { userId: LYRA, displayName: 'Lyra', value: 7935 },
  { userId: MAX, displayName: 'Sherpa_Max', value: 6420 },
  { userId: NEVE, displayName: 'Névé', value: 5110 },
  { userId: CORDEE, displayName: 'Cordée', value: 4820 },
  { userId: 'u5', displayName: 'Soren', value: 4105 },
  { userId: 'u6', displayName: 'Milo', value: 3640 },
  { userId: 'u7', displayName: 'Nora', value: 3120 },
  { userId: 'u8', displayName: 'Téo', value: 2890 },
  { userId: 'u9', displayName: 'Camille', value: 2450 },
  { userId: 'u10', displayName: 'Lina', value: 1940 },
  { userId: 'u11', displayName: 'Enzo', value: 1820 },
  { userId: 'u12', displayName: 'Chloé', value: 1650 },
  { userId: 'u13', displayName: 'Hugo', value: 1490 },
  { userId: 'u14', displayName: 'Inès', value: 1310 },
  { userId: 'u15', displayName: 'Lucas', value: 1180 },
  { userId: 'u16', displayName: 'Zoé', value: 1040 },
  { userId: 'u17', displayName: 'Arthur', value: 920 },
  { userId: 'u18', displayName: 'Jade', value: 845 },
  { userId: 'u19', displayName: 'Tom', value: 760 },
  { userId: 'u20', displayName: 'Léa', value: 690 },
  { userId: 'u21', displayName: 'Paul', value: 540 },
  { userId: 'u22', displayName: 'Manon', value: 410 },
  { userId: 'u23', displayName: 'Théo', value: 320 },
  { userId: 'u24', displayName: 'Emma', value: 215 },
];

export default defineDiscordPreview({
  id: 'leaderboard',
  label: 'Classement',
  location: 'Salon où /leaderboard est lancée, en privé depuis le Refuge, ou écho public dans #activité',
  trigger: '/leaderboard, ou le bouton Classement du Refuge (écho public sans bannière)',
  banner: 'leaderboard',
  build: async () => {
    const data = { type: LEADERBOARD_TYPE.MESSAGES, entries: SAMPLE_ENTRIES, requesterId: CORDEE };
    const interactive = renderLeaderboardCard(data, {
      page: 1,
      navigation: true,
      audience: 'self',
      banner: bannerFile('leaderboard'),
      showActivityButton: true,
    });
    const echo = renderLeaderboardCard(data, {
      page: 1,
      navigation: false,
      audience: 'public',
      banner: null,
      showActivityButton: false,
    });
    return [{ components: [interactive.container], files: interactive.files }, { components: [echo.container] }];
  },
});
