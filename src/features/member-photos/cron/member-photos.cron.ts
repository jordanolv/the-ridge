import { CronJob } from 'cron';
import { reportStorageStatus, sweepMemberPhotos } from '../services/member-photos.runtime';

const EVERY_HOUR = '0 17 * * * *';

export class MemberPhotosCron {
  private readonly job = new CronJob(EVERY_HOUR, this.run.bind(this), null, false, 'Europe/Paris');

  public start(): void {
    this.job.start();
    void reportStorageStatus().then(() => this.run());
  }

  public stop(): void {
    this.job.stop();
  }

  private async run(): Promise<void> {
    await sweepMemberPhotos().catch(error => console.error('[Mes photos] Ménage des fichiers orphelins échoué :', error));
  }
}
