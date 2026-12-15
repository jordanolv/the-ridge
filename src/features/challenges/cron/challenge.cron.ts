import { CronJob } from 'cron';
import { challengeServices } from '../services/challenge.runtime';

const TZ = 'Europe/Paris';
const EVERY_MINUTE = '0 * * * * *';

export class ChallengeCron {
  private job: CronJob;
  private running = false;

  constructor() {
    this.job = new CronJob(EVERY_MINUTE, this.run.bind(this), null, false, TZ);
  }

  public start(): void {
    this.job.start();
    const chalk = require('chalk');
    console.log(chalk.yellow('   ├─ 🏁 Challenges') + chalk.gray(' • récaps, primes et synchro chaque minute'));
  }

  public stop(): void {
    this.job.stop();
  }

  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await challengeServices().daily.tick();
    } catch (error) {
      console.error('[Challenges] Passage du cron échoué :', error);
    } finally {
      this.running = false;
    }
  }
}
