import { CronJob } from 'cron';
import type { Client } from 'discord.js';
import { tcgOpenings, tcgPublications, tcgPurchases } from '../services/tcg-boosters.runtime';

const TZ = 'Europe/Paris';
const EVERY_FIVE_SECONDS = '*/5 * * * * *';

export class TcgBoostersCron {
  private job: CronJob;
  private running = false;

  constructor(private readonly client: Client) {
    this.job = new CronJob(EVERY_FIVE_SECONDS, this.run.bind(this), null, false, TZ);
  }

  public start(): void {
    this.job.start();
    const chalk = require('chalk');
    console.log(chalk.yellow('   ├─ 🃏 TCG') + chalk.gray(' • reprise des achats et ouvertures, publication, toutes les 5 s'));
  }

  public stop(): void {
    this.job.stop();
  }

  private async run(): Promise<void> {
    if (this.running || !this.client.isReady()) return;
    this.running = true;
    try {
      await tcgPurchases().recoverStale();
      await tcgOpenings().recoverStale();
      await tcgPublications(this.client).publishDue();
    } catch (error) {
      console.error('[TCG] Passage du cron des boosters échoué :', error);
    } finally {
      this.running = false;
    }
  }
}
