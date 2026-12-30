import { CronJob } from 'cron';
import type { Client } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { gamesHubChannelNames, LOG } from '../services/games-hub.runtime';

const EVERY_MINUTE = '15 * * * * *';

export class GamesHubChannelNameCron {
  private readonly job: CronJob;

  constructor(private readonly client: Client) {
    this.job = new CronJob(EVERY_MINUTE, this.run.bind(this), null, false, 'Europe/Paris');
  }

  public start(): void {
    this.job.start();
  }

  public stop(): void {
    this.job.stop();
  }

  private async run(): Promise<void> {
    if (!this.client.isReady()) return;
    await gamesHubChannelNames(this.client)
      .refresh()
      .catch(error => LogService.error(`Nom dynamique du salon des jeux : ${(error as Error).message}`, LOG).catch(() => {}));
  }
}
