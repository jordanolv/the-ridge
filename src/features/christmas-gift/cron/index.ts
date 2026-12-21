import { BaseCronManager } from '../../../shared/cron/base-cron-manager';
import { BotClient } from '../../../bot/client';
import { ChristmasGiftCron } from './christmas-gift.cron';

export class ChristmasGiftCronManager extends BaseCronManager {
  constructor(client: BotClient) {
    super(client, 'christmas-gift');
    this.addCron(new ChristmasGiftCron(client));
  }
}
