import { Events, type Client } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { CHRISTMAS_GIFT_LOG, refreshChristmasGiftMessages } from '../services/christmas-gift.runtime';

export default {
  name: Events.ClientReady,
  once: true,

  async execute(client: Client) {
    await refreshChristmasGiftMessages(client).catch(error =>
      LogService.warning(`Messages du cadeau de Noël non actualisés : ${(error as Error).message}`, CHRISTMAS_GIFT_LOG).catch(() => {}),
    );
  },
};
