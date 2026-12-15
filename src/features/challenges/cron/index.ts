import { BaseCronManager } from '../../../shared/cron/base-cron-manager';
import { BotClient } from '../../../bot/client';
import { ChallengeCron } from './challenge.cron';

export class ChallengesCronManager extends BaseCronManager {
  constructor(client: BotClient) {
    super(client, 'challenges');
    this.addCron(new ChallengeCron());
  }
}
