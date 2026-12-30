import { BaseCronManager } from '../../../shared/cron/base-cron-manager';
import { BotClient } from '../../../bot/client';
import { MemberPhotosCron } from './member-photos.cron';

export class MemberPhotosCronManager extends BaseCronManager {
  constructor(client: BotClient) {
    super(client, 'member-photos');
    this.addCron(new MemberPhotosCron());
  }
}
