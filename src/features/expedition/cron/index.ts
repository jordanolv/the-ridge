import { BaseCronManager } from '../../../shared/cron/base-cron-manager';
import { BotClient } from '../../../bot/client';
import { ExpeditionCron } from './expedition.cron';

export class ExpeditionCronManager extends BaseCronManager {
  constructor(client: BotClient) {
    super(client, 'expedition');
    this.addCron(new ExpeditionCron(client));
  }
}
