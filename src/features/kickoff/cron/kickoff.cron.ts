import { CronJob } from 'cron';
import type { Client } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { KICKOFF_LOG, kickoffChannels, kickoffLifecycle } from '../services/kickoff.runtime';

const EVERY_FIVE_MINUTES = '0 */5 * * * *';

export class KickoffCron {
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

  private async run(): Promise<void> {
    if (!this.client.isReady()) return;
    try {
      const steps = await kickoffLifecycle(this.client).tick();
      if (steps.length > 0) await LogService.info(`Kickoff : ${steps.join(', ')}`, KICKOFF_LOG);
    } catch (error) {
      await LogService.error(`Kickoff : étape échouée, nouvel essai dans 5 minutes — ${(error as Error).message}`, KICKOFF_LOG);
    }
    try {
      await kickoffChannels(this.client).sync();
    } catch (error) {
      await LogService.warning(`Kickoff : salon du tournoi non mis à jour — ${(error as Error).message}`, KICKOFF_LOG);
    }
  }
}
