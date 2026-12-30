import { DAILY_CARD_BUTTONS, dailyRefusalCard, dailyRewardCard, nextStreakMilestone } from '../../../../features/user/services/daily.view';
import type { DailyStatusSnapshot } from '../../../../features/user/services/daily.service';
import { bannerFile } from '../../../../shared/discord/banners';
import { defineDiscordPreview } from '../discord-preview';

const HOUR = 3_600_000;

export default defineDiscordPreview({
  id: 'daily',
  label: 'Daily',
  location: 'Salon où /daily est lancée, ou en privé depuis le Refuge',
  trigger: '/daily, ou le bouton Daily du Refuge (déjà récupéré : version courte, visible par lui seul)',
  banner: 'daily',
  build: async ({ now }) => {
    const status: DailyStatusSnapshot = { hasAccount: true, canClaim: false, nextAvailableAt: now.getTime() + 3 * HOUR, lastClaimedAt: now.getTime(), totalDailies: 42, streak: 5 };
    const { container, files } = dailyRewardCard(
      {
        ok: true,
        money: 8,
        xp: 55,
        expeditions: { count: 1, tiers: ['sentier'], summary: '🥾' },
        mountain: null,
        story: 'Lyra a glissé sur une peau de banane en plein refuge et s’est relevée avec une poignée de pièces.',
        balance: 412,
        status,
        streakHighlight: null,
      },
      { nextMilestone: nextStreakMilestone([7, 14, 30], status.streak), banner: bannerFile('daily'), buttons: DAILY_CARD_BUTTONS },
    );
    return [{ components: [container], files }, { components: [dailyRefusalCard({ ok: false, reason: 'already-claimed', status })] }];
  },
});
