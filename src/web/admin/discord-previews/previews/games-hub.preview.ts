import { bannerFile } from '../../../../shared/discord/banners';
import { toParisDayYMD } from '../../../../shared/time/day-split';
import { GAME_HOURS, weekDays } from '../../../../features/arcade/schedule/services/arcade-schedule.service';
import { gamesHubPanel } from '../../../../features/games-hub/services/games-hub-panel.view';
import type { HubGame } from '../../../../features/games-hub/games-hub.types';
import { defineDiscordPreview } from '../discord-preview';

const WEEK: (HubGame | null)[] = ['bingo', 'justePrix', 'avalanche', 'enigme', 'bingo', null, null];

export default defineDiscordPreview({
  id: 'jeux',
  label: 'Salon des jeux',
  location: 'Salon unique des jeux',
  trigger: 'Panneau permanent, réédité à minuit',
  banner: 'jeux',
  build: async ({ now }) => {
    const banner = bannerFile('jeux');
    const panel = gamesHubPanel(
      {
        today: toParisDayYMD(now),
        week: weekDays(now).map((date, index) => ({ date, game: WEEK[index] })),
        gameHours: GAME_HOURS,
        quiz: { enabled: true, postHour: 13, revealHour: 22 },
      },
      banner,
    );
    return [{ components: [panel], files: [banner] }];
  },
});
