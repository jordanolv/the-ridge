import { PostedAnnouncement, RlDiscordGateway, RlLogger, RlTournamentStore } from '../rocket-league.types';
import { ANNOUNCEMENT_DELETION_CLAIM_S, ANNOUNCEMENT_DELETIONS_PER_TICK } from '../rocket-league.constants';

type DeletionStore = Pick<RlTournamentStore,
  'findStartedAnnouncements' | 'claimAnnouncementDeletion' | 'confirmAnnouncementDeletion' | 'releaseAnnouncementDeletion'>;

export interface AnnouncementExpiryDeps {
  enabled: boolean;
  tournaments: DeletionStore;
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
    const staleClaimS = nowS - ANNOUNCEMENT_DELETION_CLAIM_S;
    for (const announcement of await this.deps.tournaments.findStartedAnnouncements(nowS, staleClaimS, ANNOUNCEMENT_DELETIONS_PER_TICK)) {
      if (await this.remove(announcement, nowS, staleClaimS)) result.removed++;
    }
    return result;
  }

  private async remove(announcement: PostedAnnouncement, nowS: number, staleClaimS: number): Promise<boolean> {
    const { tournamentId, title, channelId, messageId } = announcement;
    if (!(await this.deps.tournaments.claimAnnouncementDeletion(tournamentId, nowS, staleClaimS))) return false;
    try {
      const outcome = await this.deps.discord.deleteMessage(channelId, messageId);
      await this.deps.tournaments.confirmAnnouncementDeletion(tournamentId, nowS);
      if (outcome !== 'forbidden') return true;
      this.deps.log('warning', 'Annonce de tournoi RL non supprimée',
        `${title} : le bot n'a pas le droit de supprimer le message ${messageId} dans <#${channelId}>, à retirer à la main.`);
      return false;
    } catch (error) {
      await this.deps.tournaments.releaseAnnouncementDeletion(tournamentId, nowS);
      this.deps.log('warning', 'Suppression d\'annonce RL reportée', `${title} : ${String(error)}`);
      return false;
    }
  }
}
