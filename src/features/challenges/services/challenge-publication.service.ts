import { ChallengeDeps, ChallengeRecord } from '../challenge.types';
import { PUBLISH_LEASE_MS } from '../challenge.constants';
import { discordNonce, mutateChallenge, toMutable } from './challenge-record';
import { renderHeader } from './challenge-views';
import { ChallengeThreadGuardService } from './challenge-thread-guard.service';

export type PublishResult = { ok: boolean; message: string; challenge: ChallengeRecord | null };

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class ChallengePublicationService {
  constructor(
    private readonly deps: ChallengeDeps,
    private readonly threadGuard: ChallengeThreadGuardService,
  ) {}

  async publish(id: string): Promise<PublishResult> {
    const now = this.deps.now();
    let acquired = false;
    const leased = await mutateChallenge(this.deps.challenges, id, current => {
      acquired = false;
      if (current.status === 'published' || current.status === 'closed') return null;
      if (current.status === 'publishing' && current.publishLeaseUntil && current.publishLeaseUntil > now) return null;
      acquired = true;
      return { ...toMutable(current), status: 'publishing', publishLeaseUntil: new Date(now.getTime() + PUBLISH_LEASE_MS) };
    });

    if (!leased) return { ok: false, message: 'Défi introuvable.', challenge: null };
    if (!acquired) {
      if (leased.status === 'publishing') return { ok: false, message: 'Publication déjà en cours.', challenge: leased };
      return { ok: true, message: 'Défi déjà publié.', challenge: leased };
    }
    return this.run(leased);
  }

  async resumeIfStalled(challenge: ChallengeRecord): Promise<void> {
    if (challenge.status !== 'publishing') return;
    if (challenge.publishLeaseUntil && challenge.publishLeaseUntil > this.deps.now()) return;
    await this.publish(challenge.id);
  }

  private async run(challenge: ChallengeRecord): Promise<PublishResult> {
    const links = { ...challenge.discord };
    try {
      const channelId = await this.deps.discord.ensureChannel(links.channelId);
      if (channelId !== links.channelId) {
        Object.assign(links, { channelId, headerMessageId: null, threadId: null });
        await this.deps.challenges.patchDiscord(challenge.id, { channelId, headerMessageId: null, threadId: null });
      }

      if (!links.headerMessageId) {
        const view = renderHeader({ ...challenge, status: 'published' });
        links.headerMessageId = await this.deps.discord.postMessage(channelId, view, discordNonce(`header:${challenge.id}`));
        await this.deps.challenges.patchDiscord(challenge.id, { headerMessageId: links.headerMessageId });
      }

      if (!links.threadId) {
        links.threadId = await this.deps.discord.startThread(channelId, links.headerMessageId, challenge.title);
        await this.deps.challenges.patchDiscord(challenge.id, { threadId: links.threadId });
      }
    } catch (error) {
      await this.deps.challenges.patchDiscord(challenge.id, { lastError: errorText(error) });
      await mutateChallenge(this.deps.challenges, challenge.id, current =>
        current.status === 'publishing' ? { ...toMutable(current), status: 'draft', publishLeaseUntil: null } : null);
      await this.deps.log('error', 'Publication du défi échouée', `« ${challenge.title} » : ${errorText(error)}`);
      return { ok: false, message: `Publication impossible : ${errorText(error)}`, challenge: await this.deps.challenges.get(challenge.id) };
    }

    const published = await mutateChallenge(this.deps.challenges, challenge.id, current =>
      current.status === 'publishing'
        ? { ...toMutable(current), status: 'published', publishLeaseUntil: null, publishedAt: current.publishedAt ?? this.deps.now() }
        : null);
    await this.deps.challenges.patchDiscord(challenge.id, { lastError: null });
    await this.syncHeader(challenge.id);
    await this.deps.log('info', 'Défi publié', `« ${challenge.title} » publié dans <#${links.channelId}>, fil <#${links.threadId}>.`);
    if (published) await this.threadGuard.warnIfUnenforceable(published);
    return { ok: true, message: 'Défi publié.', challenge: published };
  }

  /**
   * Pour un défi clos, l'entête à jour fait sortir le défi du suivi du cron : il ne l'est qu'une
   * fois toutes les preuves closes et toutes les cartes resynchronisées, quel que soit l'appelant.
   */
  private async closingDone(id: string): Promise<boolean> {
    const open = await this.deps.proofs.listByChallenge(id, ['pending', 'validating']);
    if (open.length) return false;
    return (await this.deps.proofs.listUnsyncedCards(id)).length === 0;
  }

  async syncHeader(id: string): Promise<void> {
    const challenge = await this.deps.challenges.get(id);
    if (!challenge) return;
    const { channelId, headerMessageId, headerSyncedRevision, headerInvalidations } = challenge.discord;
    if (!channelId || !headerMessageId || headerSyncedRevision === challenge.revision) return;
    if (challenge.status === 'closed' && !(await this.closingDone(id))) return;
    try {
      await this.deps.discord.editMessage(channelId, headerMessageId, renderHeader(challenge));
      await this.deps.challenges.confirmHeader(id, challenge.revision, headerInvalidations ?? 0);
    } catch (error) {
      await this.deps.challenges.patchDiscord(id, { lastError: `Entête : ${errorText(error)}` });
    }
  }
}
