import { BaseCronManager } from '../../../shared/cron/base-cron-manager';
import { BotClient } from '../../../bot/client';
import { HighlightsCron } from './highlights.cron';

export class HighlightsCronManager extends BaseCronManager {
  constructor(client: BotClient) {
    super(client, 'highlights');
    this.addCron(new HighlightsCron(client));
  }
}
