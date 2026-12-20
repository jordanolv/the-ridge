import { CronJob } from 'cron';
import { BotClient } from '../../../bot/client';
import { QuizService } from '../services/quiz.service';

const TZ = 'Europe/Paris';
export const QUIZ_POST_HOUR = 13;
export const QUIZ_REVEAL_HOUR = 22;

export class QuizCron {
  private postJob: CronJob;
  private revealJob: CronJob;
  private client: BotClient;

  constructor(client: BotClient) {
    this.client = client;

    this.postJob = new CronJob(
      `0 0 ${QUIZ_POST_HOUR} * * *`,
      () => QuizService.post(this.client),
      null,
      false,
      TZ,
    );

    this.revealJob = new CronJob(
      `0 0 ${QUIZ_REVEAL_HOUR} * * *`,
      () => QuizService.revealActive(this.client),
      null,
      false,
      TZ,
    );
  }

  public start(): void {
    this.postJob.start();
    this.revealJob.start();
    const chalk = require('chalk');
    console.log(
      chalk.yellow('   ├─ ❓ Quiz') +
        chalk.gray(` • 1 question/jour à ${QUIZ_POST_HOUR}h, révélation ${QUIZ_REVEAL_HOUR}h`),
    );
  }

  public stop(): void {
    this.postJob.stop();
    this.revealJob.stop();
  }
}
