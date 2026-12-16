import { BaseCronManager } from '../../../shared/cron/base-cron-manager';
import { BotClient } from '../../../bot/client';
import { RocketLeagueCron } from './rl.cron';

export class RocketLeagueCronManager extends BaseCronManager {
  constructor(client: BotClient) {
    super(client, 'rocket-league');
    this.addCron(new RocketLeagueCron());
  }
}
