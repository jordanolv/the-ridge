import { bannerFile } from '../../../../shared/discord/banners';
import { parisMidnightUTC } from '../../../../shared/time/day-split';
import { activityLine, championLine, lastWeekContainer, nextWeekContainer } from '../../../../shared/weekly-recap/weekly-recap.service';
import { weekDays, weekScheduleFooter, weekScheduleLines } from '../../../../features/arcade/schedule/services/arcade-schedule.service';
import { defineDiscordPreview } from '../discord-preview';
import { CORDEE, GAMES_CHANNEL, LYRA, MAX, NEVE } from '../samples';

const DAY = 86_400_000;

export default defineDiscordPreview({
  id: 'champions',
  label: 'Récap du lundi',
  location: 'Salon des annonces des jeux',
  trigger: 'Chaque lundi à minuit',
  banner: 'champions',
  build: async ({ now }) => {
    const banner = bannerFile('champions');
    const days = weekDays(now);
    const [thisMonday, thisSunday] = [parisMidnightUTC(days[0]), parisMidnightUTC(days[6])];
    const lastWeek = lastWeekContainer({
      guildName: 'The Ridge',
      lastMonday: new Date(thisMonday.getTime() - 7 * DAY),
      lastSunday: new Date(thisMonday.getTime() - DAY),
      activityLines: [
        { userId: LYRA, points: 48_210 },
        { userId: MAX, points: 39_870 },
        { userId: NEVE, points: 21_400 },
      ].map(activityLine),
      championLines: [
        { userId: MAX, wins: 3, byGame: { bingo: 2, enigme: 1 } },
        { userId: CORDEE, wins: 2, byGame: { justePrix: 1, avalanche: 1 } },
      ].map(championLine),
      wins: 5,
      banner,
    });
    const nextWeek = nextWeekContainer({
      thisMonday,
      thisSunday,
      lines: weekScheduleLines(days, { [days[0]]: 'bingo', [days[1]]: 'enigme', [days[2]]: 'justePrix', [days[3]]: 'avalanche', [days[4]]: 'bingo' }, days[0]),
      footer: weekScheduleFooter(GAMES_CHANNEL),
    });
    return [{ components: [lastWeek, nextWeek], files: [banner] }];
  },
});
