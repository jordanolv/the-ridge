import { CronJob } from 'cron';
import type { Client } from 'discord.js';
import { TcgCatalogRepository } from '../repositories/tcg-catalog.repository';
import { tcgOpenings, tcgPublications, tcgPurchases } from '../services/tcg-boosters.runtime';
import { tcgTrades } from '../services/tcg-trades.runtime';

const TZ = 'Europe/Paris';
const EVERY_FIVE_SECONDS = '*/5 * * * * *';

export class TcgBoostersCron {
  private job: CronJob;
  private running = false;

  constructor(private readonly client: Client) {
    this.job = new CronJob(EVERY_FIVE_SECONDS, this.run.bind(this), null, false, TZ);
  }

  public start(): void {
    TcgCatalogRepository.upgradeStepOneDefaults().catch(error => console.error('[TCG] Mise à jour des réglages par défaut échouée :', error));
    this.job.start();
    const chalk = require('chalk');
    console.log(chalk.yellow('   ├─ 🃏 TCG') + chalk.gray(' • reprise des achats, ouvertures et échanges, publication, expiration des offres, toutes les 5 s'));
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
      await tcgTrades(this.client).maintain();
    } catch (error) {
      console.error('[TCG] Passage du cron des boosters échoué :', error);
    } finally {
      this.running = false;
    }
  }
}
