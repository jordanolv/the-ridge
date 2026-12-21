import { CronJob } from 'cron';
import type { Client } from 'discord.js';
import { refreshChristmasGiftMessages } from '../services/christmas-gift.runtime';

const CHRISTMAS_AND_BOXING_DAY_MIDNIGHT = '1 0 0 25,26 12 *';

export class ChristmasGiftCron {
  private readonly job: CronJob;

  constructor(private readonly client: Client) {
    this.job = new CronJob(CHRISTMAS_AND_BOXING_DAY_MIDNIGHT, this.run.bind(this), null, false, 'Europe/Paris');
  }

  public start(): void {
    this.job.start();
  }

  public stop(): void {
    this.job.stop();
  }

  private async run(): Promise<void> {
    if (!this.client.isReady()) return;
    await refreshChristmasGiftMessages(this.client).catch(error => console.error('[Cadeau de Noël] Actualisation échouée :', error));
  }
}
