import { Events, type Client } from 'discord.js';
import { BotEventBus } from '../../../shared/events/bot-event-bus';
import { provideDailyStreakAnnouncer } from '../../../shared/highlights/daily-streak-highlights';
import { getGuildId } from '../../../shared/guild';
import { LogService } from '../../../shared/logs/logs.service';
import { HIGHLIGHTS_LOG_FEATURE, serverHighlights } from '../services/highlights.runtime';

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client: Client) {
    try {
      const guildId = getGuildId();
      const highlights = serverHighlights(client);
      BotEventBus.on('rocket-league:ranks:observed', event => highlights.rlRanksObserved(guildId, event.members).then(() => {}));
      provideDailyStreakAnnouncer(event => highlights.dailyStreakReached(guildId, event));
    } catch (error) {
      await LogService.error(`Vie du serveur non branchée : ${(error as Error).message}`, { feature: HIGHLIGHTS_LOG_FEATURE, title: 'Vie du serveur' })
        .catch(() => {});
    }
  },
};
