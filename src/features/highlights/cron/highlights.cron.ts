import { CronJob } from 'cron';
import type { Client } from 'discord.js';
import { getGuildId } from '../../../shared/guild';
import { serverHighlights } from '../services/highlights.runtime';

const EVERY_MINUTE = '40 * * * * *';

export class HighlightsCron {
  private readonly job: CronJob;
  private running = false;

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
    if (this.running || !this.client.isReady()) return;
    this.running = true;
    try {
      await serverHighlights(this.client).checkLeader(getGuildId());
    } catch (error) {
      console.error('[Vie du serveur] Vérification du n°1 échouée :', error);
    } finally {
      this.running = false;
    }
  }
}
