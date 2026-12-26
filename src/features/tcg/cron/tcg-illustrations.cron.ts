import { CronJob } from 'cron';
import { tcgIllustrationBatches } from '../services/tcg-illustration.runtime';

const TZ = 'Europe/Paris';
const EVERY_THIRTY_SECONDS = '*/30 * * * * *';

export class TcgIllustrationsCron {
  private job: CronJob;
  private running = false;

  constructor() {
    this.job = new CronJob(EVERY_THIRTY_SECONDS, this.run.bind(this), null, false, TZ);
  }

  public start(): void {
    this.job.start();
    const chalk = require('chalk');
    console.log(chalk.yellow('   ├─ 🎨 TCG') + chalk.gray(' • envoi et relevé des lots d’illustrations, toutes les 30 s'));
  }

  public stop(): void {
    this.job.stop();
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await tcgIllustrationBatches().tick();
    } catch (error) {
      console.error('[TCG] Passage du cron des illustrations échoué :', error);
    } finally {
      this.running = false;
    }
  }
}
