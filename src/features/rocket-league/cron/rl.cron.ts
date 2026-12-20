import { CronJob } from 'cron';
import { rlRankServices, rlServices } from '../services/rl.runtime';
import { LogService } from '../../../shared/logs/logs.service';
import { LOG_FEATURE, RL_RANKS_TICK_CRON } from '../rocket-league.constants';
import { isRocketLeagueEnabled } from '../../../shared/config/features';

const TZ = 'Europe/Paris';
const EVERY_MINUTE = '0 * * * * *';
const EVERY_TEN_MINUTES = '30 */10 * * * *';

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
      new CronJob(EVERY_MINUTE, guarded('Annonces', () => rlServices().tournaments.tick()), null, false, TZ),
      new CronJob(EVERY_MINUTE, guarded('Retrait des annonces', () => rlServices().announcementExpiry.tick()), null, false, TZ),
      new CronJob(EVERY_MINUTE, guarded('Boutique', () => rlServices().shop.tick()), null, false, TZ),
      new CronJob(RL_RANKS_TICK_CRON, guarded('Rôles de rank', () => rlRankServices().ranks.rolesTick()), null, false, TZ),
      new CronJob(RL_RANKS_TICK_CRON, guarded('Podium hebdo', () => rlRankServices().podium.tick()), null, false, TZ),
    ];
  }

  public start(): void {
    const chalk = require('chalk');
    if (!isRocketLeagueEnabled()) {
      console.log(chalk.yellow('   ├─ 🚀 Rocket League') + chalk.gray(' • désactivé (FEATURE_ROCKET_LEAGUE=false)'));
      return;
    }
    if (!rlServices().enabled) {
      console.warn(chalk.yellow('   ├─ 🚀 Rocket League') + chalk.gray(' • désactivé : PRIME_API_TOKEN absent'));
      LogService.warning('PRIME_API_TOKEN absent : annonces de tournois, boutique, ranks et podium Rocket League désactivés.', {
        feature: LOG_FEATURE, title: 'Rocket League désactivé',
      }).catch(() => {});
      return;
    }
    this.jobs.forEach((job) => job.start());
    console.log(chalk.yellow('   ├─ 🚀 Rocket League') + chalk.gray(' • planning EU à 9 h 30, 15 h 30 et 21 h 30, annonces à T−30 min retirées au début du tournoi, boutique quotidienne, rôles de rank et podium du lundi à 10 h'));
  }

  public stop(): void {
    this.jobs.forEach((job) => job.stop());
  }
}
