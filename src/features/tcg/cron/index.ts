import { BaseCronManager } from '../../../shared/cron/base-cron-manager';
import { BotClient } from '../../../bot/client';
import { TcgBoostersCron } from './tcg-boosters.cron';
import { TcgIllustrationsCron } from './tcg-illustrations.cron';

export class TcgCronManager extends BaseCronManager {
  constructor(client: BotClient) {
    super(client, 'tcg');
    this.addCron(new TcgBoostersCron(client));
    this.addCron(new TcgIllustrationsCron());
  }
}
