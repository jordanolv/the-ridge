import { CronJob } from 'cron';
import { rlServices } from '../services/rl.runtime';
import { LogService } from '../../../shared/logs/logs.service';
import { LOG_FEATURE } from '../rocket-league.constants';

const TZ = 'Europe/Paris';
const EVERY_MINUTE = '0 * * * * *';
const EVERY_TEN_MINUTES = '30 */10 * * * *';
const AFTER_SHOP_ROTATION = '0 5 21,22 * * *';

function guarded(label: string, task: () => Promise<unknown>): () => Promise<void> {
  let running = false;
  return async () => {
    if (running) return;
    running = true;
    try {
      await task();
    } catch (error) {
      console.error(`[Rocket League] ${label} échoué :`, error);
    } finally {
      running = false;
    }
  };
}

export class RocketLeagueCron {
  private jobs: CronJob[];

  constructor() {
    this.jobs = [
      new CronJob(EVERY_TEN_MINUTES, guarded('Synchro du planning', () => rlServices().schedule.syncIfDue()), null, false, TZ),
      new CronJob(EVERY_MINUTE, guarded('Rappels', () => rlServices().reminders.tick()), null, false, TZ),
      new CronJob(AFTER_SHOP_ROTATION, guarded('Boutique', () => rlServices().shop.publishIfChanged()), null, false, TZ),
    ];
  }

  public start(): void {
    const chalk = require('chalk');
    if (!rlServices().enabled) {
      console.warn(chalk.yellow('   ├─ 🚀 Rocket League') + chalk.gray(' • désactivé : PRIME_API_TOKEN absent'));
      LogService.warning('PRIME_API_TOKEN absent : rappels de tournois et boutique Rocket League désactivés.', {
        feature: LOG_FEATURE, title: 'Rocket League désactivé',
      }).catch(() => {});
      return;
    }
    this.jobs.forEach((job) => job.start());
    console.log(chalk.yellow('   ├─ 🚀 Rocket League') + chalk.gray(' • planning EU toutes les 6 h, rappels à T−30 min, boutique après rotation'));
  }

  public stop(): void {
    this.jobs.forEach((job) => job.stop());
  }
}
