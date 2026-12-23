import { BaseCronManager } from '../../../shared/cron/base-cron-manager';
import { BotClient } from '../../../bot/client';
import { KickoffCron } from './kickoff.cron';

export class KickoffCronManager extends BaseCronManager {
  constructor(client: BotClient) {
    super(client, 'kickoff');
    this.addCron(new KickoffCron(client));
  }
}
