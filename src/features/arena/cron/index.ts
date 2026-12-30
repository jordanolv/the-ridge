import { BaseCronManager } from '../../../shared/cron/base-cron-manager';
import { BotClient } from '../../../bot/client';
import { ArenaCron } from './arena.cron';

export class ArenaCronManager extends BaseCronManager {
  constructor(client: BotClient) {
    super(client, 'arena');
    this.addCron(new ArenaCron(client));
  }
}
