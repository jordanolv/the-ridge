import { bannerFile } from '../../../../shared/discord/banners';
import { toParisDayYMD } from '../../../../shared/time/day-split';
import { GAME_HOURS, weekDays } from '../../../../features/arcade/schedule/services/arcade-schedule.service';
import { gamesHubPanel, type DayWinner } from '../../../../features/games-hub/services/games-hub-panel.view';
import type { HubGame } from '../../../../features/games-hub/games-hub.types';
import { defineDiscordPreview } from '../discord-preview';
import { CORDEE, LYRA, MAX, NEVE } from '../samples';

const WEEK: (HubGame | null)[] = ['bingo', 'justePrix', 'avalanche', 'enigme', 'bingo', null, null];
const WINNERS: DayWinner[][] = [
  [{ userId: LYRA, rank: 1 }],
  [{ userId: MAX, rank: 1 }],
  [{ userId: NEVE, rank: 1 }],
  [{ userId: CORDEE, rank: 1 }, { userId: LYRA, rank: 2 }, { userId: MAX, rank: 3 }],
  [{ userId: LYRA, rank: 1 }],
  [],
  [],
];

export default defineDiscordPreview({
  id: 'jeux',
  label: 'Salon des jeux',
  location: 'Salon unique des jeux',
  trigger: 'Panneau permanent, réédité à minuit',
  banner: 'jeux',
  build: async ({ now }) => {
    const banner = bannerFile('jeux');
    const today = toParisDayYMD(now);
    const panel = gamesHubPanel(
      {
        today,
        week: weekDays(now).map((date, index) => ({ date, game: WEEK[index], winners: date < today ? WINNERS[index] : [] })),
        gameHours: GAME_HOURS,
        quiz: { enabled: true, postHour: 13, revealHour: 22 },
      },
      banner,
    );
    return [{ components: [panel], files: [banner] }];
  },
});
