import { ChallengeDeps, ChallengeRecord } from '../challenge.types';
import { renderThreadNotice } from './challenge-views';
import { ThreadMessage, isOffTopic } from './thread-guard.rules';

export const NOTICE_TTL_MS = 8_000;
export const NOTICE_COOLDOWN_MS = 60_000;
export const PERMISSION_WARNING_INTERVAL_MS = 60 * 60_000;

export type GuardOutcome = 'kept' | 'removed';

export interface ModerationStatus {
  active: boolean;
  /** `true` : le bot n'a pas *Gérer les messages* ; `null` : non vérifiable (Discord injoignable). */
  missingPermission: boolean | null;
}

export class ChallengeThreadGuardService {
  private readonly lastNotice = new Map<string, number>();
  private readonly lastPermissionWarning = new Map<string, number>();

  constructor(private readonly deps: ChallengeDeps) {}

  async inspect(message: ThreadMessage): Promise<GuardOutcome> {
    const challenge = await this.deps.challenges.findByThread(message.threadId);
    if (!challenge || !isOffTopic(challenge, message)) return 'kept';

    const removal = await this.deps.discord.deleteMessage(message.threadId, message.messageId);
    if (removal === 'forbidden') {
      await this.warnMissingPermission(challenge);
      return 'kept';
    }
    if (removal === 'deleted') await this.notify(challenge, message);
    return 'removed';
  }

  async status(challenge: ChallengeRecord): Promise<ModerationStatus> {
    if (!challenge.proofOnlyThread || challenge.status === 'closed') return { active: false, missingPermission: false };
    const allowed = await this.deps.discord.canManageMessages(challenge.discord.threadId ?? challenge.discord.channelId);
    return { active: true, missingPermission: allowed === null ? null : !allowed };
  }

  async warnIfUnenforceable(challenge: ChallengeRecord): Promise<void> {
    if ((await this.status(challenge)).missingPermission) await this.warnMissingPermission(challenge);
  }

  private async notify(challenge: ChallengeRecord, message: ThreadMessage): Promise<void> {
    const key = `${message.threadId}:${message.author.id}`;
    const now = this.deps.now().getTime();
    if (now - (this.lastNotice.get(key) ?? -Infinity) < NOTICE_COOLDOWN_MS) return;
    this.lastNotice.set(key, now);
    this.forgetOlderThan(this.lastNotice, now - NOTICE_COOLDOWN_MS);

    const discussion = await this.deps.discord.discussionChannelId();
    await this.deps.discord.postNotice(message.threadId, renderThreadNotice(challenge, message.author.id, discussion), NOTICE_TTL_MS);
  }

  private async warnMissingPermission(challenge: ChallengeRecord): Promise<void> {
    const now = this.deps.now().getTime();
    if (now - (this.lastPermissionWarning.get(challenge.id) ?? -Infinity) < PERMISSION_WARNING_INTERVAL_MS) return;
    this.lastPermissionWarning.set(challenge.id, now);
    const where = challenge.discord.threadId ? `le fil <#${challenge.discord.threadId}>` : '#challenges';
    await this.deps.log('warning', 'Fil réservé aux preuves inactif',
      `« ${challenge.title} » : le bot n'a pas la permission Gérer les messages dans ${where}, les messages hors preuve restent. Donne-la-lui sur #challenges, ou désactive l'option au dashboard.`);
  }

  private forgetOlderThan(entries: Map<string, number>, threshold: number): void {
    for (const [key, at] of entries) if (at < threshold) entries.delete(key);
  }
}
