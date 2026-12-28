import { BaseCronManager } from '../../../shared/cron/base-cron-manager';
import { BotClient } from '../../../bot/client';
import { RefugePanelCron } from './refuge-panel.cron';

export class RefugeCronManager extends BaseCronManager {
  constructor(client: BotClient) {
    super(client, 'refuge');
    this.addCron(new RefugePanelCron(client));
  }
}
