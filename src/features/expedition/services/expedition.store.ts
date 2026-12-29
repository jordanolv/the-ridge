import type { ExpeditionCategory, ExpeditionDraw, ExpeditionPublicationOutcome, ExpeditionRun } from '../expedition.types';

export interface NewExpeditionRun {
  runId: string;
  guildId: string;
  userId: string;
  category: ExpeditionCategory;
  startedAt: Date;
  endsAt: Date;
  draw: ExpeditionDraw;
}

export const activeKey = (guildId: string, userId: string) => `${guildId}:${userId}`;

export const newRunRecord = (run: NewExpeditionRun): ExpeditionRun => ({
  ...run,
  status: 'active',
  arrivedNew: null,
  settledAt: null,
  publishStatus: null,
  publishAttempts: 0,
  publishLeaseUntil: null,
  firstPublishAttemptAt: null,
  publishReachedDiscord: false,
  nextAttemptAt: null,
  publishChannelId: null,
  publishedMessageId: null,
  publishError: null,
});

export interface ExpeditionRunStore {
  active(guildId: string, userId: string): Promise<ExpeditionRun | null>;
  /** `false` si le membre a déjà une expédition en cours : l'unicité est garantie par la base, pas par une lecture. */
  start(run: NewExpeditionRun): Promise<boolean>;
  find(runId: string): Promise<ExpeditionRun | null>;
  due(now: Date, limit: number): Promise<ExpeditionRun[]>;
  /** N'écrit que si rien n'est encore figé ; rend l'état relu. */
  fixArrival(runId: string, arrivedNew: boolean): Promise<ExpeditionRun | null>;
  /** Libère l'emplacement et met la publication en file ; `false` si c'était déjà fait. */
  settle(runId: string, at: Date): Promise<boolean>;
  /**
   * Prend une publication due, ou reprend une tentative dont le bail a expiré tant que Discord dédoublonne encore son `nonce`.
   * Une reprise après bail expiré compte comme un envoi peut-être reçu.
   */
  claimPublication(runId: string, now: Date, leaseUntil: Date, nonceSince: Date): Promise<ExpeditionRun | null>;
  completePublication(runId: string, leaseUntil: Date, outcome: ExpeditionPublicationOutcome): Promise<boolean>;
  duePublications(now: Date, nonceSince: Date, limit: number): Promise<string[]>;
  /** Tentatives restées en vol au-delà de la fenêtre du `nonce` : passées en `failed`, jamais renvoyées à l'aveugle. */
  abandonUncertain(now: Date, nonceSince: Date, limit: number): Promise<ExpeditionRun[]>;
}
