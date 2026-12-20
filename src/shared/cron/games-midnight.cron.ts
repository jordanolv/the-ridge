import { CronJob } from 'cron';
import type { BotClient } from '../../bot/client';
import { AvalancheService } from '../../features/arcade/avalanche/services/avalanche.service';
import { AVALANCHE_ELIMINATION_END_HOUR, AVALANCHE_REGISTRATION_END_HOUR } from '../../features/arcade/avalanche/constants/avalanche.constants';
import { BingoService } from '../../features/arcade/bingo/services/bingo.service';
import { BINGO_SPAWN_HOUR } from '../../features/arcade/bingo/constants/bingo.constants';
import { EnigmeService } from '../../features/arcade/enigme/services/enigme.service';
import { ENIGME_REVEAL_HOUR, ENIGME_SPAWN_HOUR } from '../../features/arcade/enigme/constants/enigme.constants';
import { JustePrixService } from '../../features/arcade/juste-prix/services/juste-prix.service';
import { JP_REVEAL_HOUR, JP_SPAWN_HOUR } from '../../features/arcade/juste-prix/constants/juste-prix.constants';
import { runGamesHubMidnight } from '../../features/games-hub/services/games-hub.runtime';
import { LogService } from '../logs/logs.service';

const TZ = 'Europe/Paris';

export interface MidnightStep {
  name: string;
  run: () => Promise<unknown>;
}

/** Étapes l'une après l'autre : le salon des jeux est vidé avant que le premier jeu du jour ne publie. */
export async function runMidnightSteps(steps: MidnightStep[], onError: (step: string, error: unknown) => void): Promise<void> {
  for (const step of steps) {
    try {
      await step.run();
    } catch (error) {
      onError(step.name, error);
    }
  }
}

export function gamesMidnightSteps(client: BotClient): MidnightStep[] {
  return [
    { name: 'Salon des jeux', run: () => runGamesHubMidnight(client) },
    { name: 'Bingo', run: () => BingoService.planDay(client) },
    { name: 'Énigme', run: () => EnigmeService.planDay(client) },
    { name: 'Juste Prix', run: () => JustePrixService.planDay(client) },
    { name: 'Avalanche', run: () => AvalancheService.planDay(client) },
  ];
}

export class GamesMidnightCron {
  private readonly job: CronJob;

  constructor(private readonly client: BotClient) {
    this.job = new CronJob('0 0 0 * * *', () => this.run(), null, false, TZ);
  }

  public start(): void {
    this.job.start();
    const chalk = require('chalk');
    console.log(chalk.yellow('   ├─ 🕹️ Jeux du jour') + chalk.gray(` • minuit ${TZ} : nettoyage du salon des jeux, puis planning du jour`));
    console.log(chalk.yellow('   │  ├─ 🎯 Bingo') + chalk.gray(` • lancement ${BINGO_SPAWN_HOUR}h`));
    console.log(chalk.yellow('   │  ├─ 🧩 Énigme') + chalk.gray(` • lancement ${ENIGME_SPAWN_HOUR}h, révélation ${ENIGME_REVEAL_HOUR}h`));
    console.log(chalk.yellow('   │  ├─ 💰 Juste Prix') + chalk.gray(` • lancement ${JP_SPAWN_HOUR}h, révélation ${JP_REVEAL_HOUR}h`));
    console.log(chalk.yellow('   │  └─ 🏔️ Avalanche') + chalk.gray(` • inscriptions jusqu'à ${AVALANCHE_REGISTRATION_END_HOUR}h, fin ${AVALANCHE_ELIMINATION_END_HOUR}h`));
  }

  public stop(): void {
    this.job.stop();
  }

  private run(): Promise<void> {
    return runMidnightSteps(gamesMidnightSteps(this.client), (step, error) =>
      void LogService.error(`Minuit — étape « ${step} » en échec : ${(error as Error).message}`, { feature: '🕹️ Arcade', title: '🌙 Minuit' }).catch(() => {}),
    );
  }
}
