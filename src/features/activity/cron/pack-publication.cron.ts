import { CronJob } from 'cron';
import type { Client } from 'discord.js';
import { packOpenings } from '../services/pack-opening.runtime';
import { packPublications } from '../services/pack-publication.runtime';

const TZ = 'Europe/Paris';
const EVERY_FIVE_SECONDS = '*/5 * * * * *';

export class PackPublicationCron {
  private job: CronJob;
  private running = false;

  constructor(private readonly client: Client) {
    this.job = new CronJob(EVERY_FIVE_SECONDS, this.run.bind(this), null, false, TZ);
  }

  public start(): void {
    this.job.start();
    const chalk = require('chalk');
    console.log(chalk.yellow('   ├─ 📦 Activity') + chalk.gray(' • publication des packs ouverts, toutes les 5 s'));
  }

  public stop(): void {
    this.job.stop();
  }

  private async run(): Promise<void> {
    if (this.running || !this.client.isReady()) return;
    this.running = true;
    try {
      await packOpenings().recoverPending();
      await packPublications(this.client).sweep();
    } catch (error) {
      console.error('[Activity] Passage du cron de publication échoué :', error);
    } finally {
      this.running = false;
    }
  }
}
