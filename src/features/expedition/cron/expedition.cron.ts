import { CronJob } from 'cron';
import type { Client } from 'discord.js';
import { expeditionPublications, expeditions, expeditionTestDebitEnabled } from '../services/expedition.runtime';

const TZ = 'Europe/Paris';
const EVERY_FIFTEEN_SECONDS = '*/15 * * * * *';

export class ExpeditionCron {
  private job: CronJob;
  private running = false;

  constructor(private readonly client: Client) {
    this.job = new CronJob(EVERY_FIFTEEN_SECONDS, this.run.bind(this), null, false, TZ);
  }

  public start(): void {
    this.job.start();
    const chalk = require('chalk');
    const debit = expeditionTestDebitEnabled() ? ', tarifs débités au départ (bot de test)' : '';
    console.log(chalk.yellow('   ├─ 🏔️ Expéditions') + chalk.gray(` • retours et annonces dans le salon d’activité, toutes les 15 s${debit}`));
  }

  public stop(): void {
    this.job.stop();
  }

  private async run(): Promise<void> {
    if (this.running || !this.client.isReady()) return;
    this.running = true;
    try {
      await expeditions().reconcilePayments();
      await expeditions().settleDue();
      await expeditionPublications(this.client).publishDue();
    } catch (error) {
      console.error('[Expédition] Passage du cron échoué :', error);
    } finally {
      this.running = false;
    }
  }
}
