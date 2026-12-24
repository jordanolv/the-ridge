import { CronJob } from 'cron';
import type { Client } from 'discord.js';
import mongoose from 'mongoose';
import { LogService } from '../../../shared/logs/logs.service';
import { migrateArenaCollections } from '../migrations/arena-collections.migration';
import { ARENA_LOG, arenaChannels, arenaLifecycle, enabledDisciplines } from '../services/arena.runtime';

const EVERY_FIVE_MINUTES = '0 */5 * * * *';

export class ArenaCron {
  private readonly job: CronJob;
  private migrated = false;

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
    await this.migrateOnce();
    for (const discipline of enabledDisciplines()) {
      const name = discipline.view.name;
      try {
        const steps = await arenaLifecycle(this.client, discipline).tick();
        if (steps.length > 0) await LogService.info(`${name} : ${steps.join(', ')}`, ARENA_LOG);
      } catch (error) {
        await LogService.error(`${name} : étape échouée, nouvel essai dans 5 minutes — ${(error as Error).message}`, ARENA_LOG);
      }
    }
    try {
      await arenaChannels(this.client).sync();
    } catch (error) {
      await LogService.warning(`Arène : salons des tournois non mis à jour — ${(error as Error).message}`, ARENA_LOG);
    }
  }

  private async migrateOnce(): Promise<void> {
    const db = mongoose.connection.db;
    if (this.migrated || !db) return;
    try {
      const report = await migrateArenaCollections(db);
      this.migrated = true;
      if (report.editionsTagged > 0 || report.droppedIndexes.length > 0) {
        await LogService.info(`Arène : ${report.editionsTagged} édition(s) rattachée(s) à Rocket League, index retirés : ${report.droppedIndexes.join(', ') || 'aucun'}`, ARENA_LOG);
      }
    } catch (error) {
      await LogService.error(`Arène : migration des éditions échouée, nouvel essai dans 5 minutes — ${(error as Error).message}`, ARENA_LOG);
    }
  }
}
