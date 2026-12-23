import { BaseCronManager } from '../../../shared/cron/base-cron-manager';
import { BotClient } from '../../../bot/client';
import { GamesHubChannelNameCron } from './games-hub-channel-name.cron';

export class GamesHubCronManager extends BaseCronManager {
  constructor(client: BotClient) {
    super(client, 'games-hub');
    this.addCron(new GamesHubChannelNameCron(client));
  }
}
