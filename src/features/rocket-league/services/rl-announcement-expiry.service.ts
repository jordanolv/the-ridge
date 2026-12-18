import { PostedAnnouncement, RlDiscordGateway, RlLogger, RlTournamentStore } from '../rocket-league.types';
import { ANNOUNCEMENT_DELETIONS_PER_TICK } from '../rocket-league.constants';

export interface AnnouncementExpiryDeps {
  enabled: boolean;
  tournaments: Pick<RlTournamentStore, 'findStartedAnnouncements' | 'claimAnnouncementDeletion' | 'releaseAnnouncementDeletion'>;
  discord: Pick<RlDiscordGateway, 'deleteMessage'>;
  log: RlLogger;
  now: () => Date;
}

export interface ExpiryResult {
  removed: number;
}

export class RlAnnouncementExpiryService {
  constructor(private readonly deps: AnnouncementExpiryDeps) {}

  async tick(): Promise<ExpiryResult> {
    const result: ExpiryResult = { removed: 0 };
    if (!this.deps.enabled) return result;
    const nowS = Math.floor(this.deps.now().getTime() / 1000);
    for (const announcement of await this.deps.tournaments.findStartedAnnouncements(nowS, ANNOUNCEMENT_DELETIONS_PER_TICK)) {
      if (await this.remove(announcement, nowS)) result.removed++;
    }
    return result;
  }

  private async remove(announcement: PostedAnnouncement, nowS: number): Promise<boolean> {
    if (!(await this.deps.tournaments.claimAnnouncementDeletion(announcement.tournamentId, nowS))) return false;
    try {
      const outcome = await this.deps.discord.deleteMessage(announcement.channelId, announcement.messageId);
      if (outcome !== 'forbidden') return true;
      this.deps.log('warning', 'Annonce de tournoi RL non supprimée',
        `${announcement.title} : le bot n'a pas le droit de supprimer le message ${announcement.messageId} dans <#${announcement.channelId}>, à retirer à la main.`);
      return false;
    } catch (error) {
      await this.deps.tournaments.releaseAnnouncementDeletion(announcement.tournamentId);
      this.deps.log('warning', 'Suppression d\'annonce RL reportée', `${announcement.title} : ${String(error)}`);
      return false;
    }
  }
}
