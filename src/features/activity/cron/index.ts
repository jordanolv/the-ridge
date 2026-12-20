import { BaseCronManager } from '../../../shared/cron/base-cron-manager';
import { BotClient } from '../../../bot/client';
import { PackPublicationCron } from './pack-publication.cron';

export class ActivityCronManager extends BaseCronManager {
  constructor(client: BotClient) {
    super(client, 'activity');
    this.addCron(new PackPublicationCron(client));
  }
}
