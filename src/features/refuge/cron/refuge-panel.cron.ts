import { CronJob } from 'cron';
import type { Client } from 'discord.js';
import { refugePanelRefresh } from '../services/refuge-panel.refresh';

/** Le programme change d'état à heure fixe (début du quiz, soirée qui démarre) sans événement à écouter. */
const EVERY_FIVE_MINUTES = '20 */5 * * * *';

export class RefugePanelCron {
  private readonly job: CronJob;

  constructor(private readonly client: Client) {
    this.job = new CronJob(EVERY_FIVE_MINUTES, this.run.bind(this), null, false, 'Europe/Paris');
  }

  public start(): void {
    this.job.start();
  }

  public stop(): void {
    this.job.stop();
  }

  private run(): void {
    if (this.client.isReady()) void refugePanelRefresh(this.client).trigger();
  }
}
