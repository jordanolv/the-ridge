export type ProofKind = 'video' | 'image';
export const PROOF_KINDS: ProofKind[] = ['video', 'image'];

export type ChallengeStatus = 'draft' | 'publishing' | 'published' | 'closed';

export type ProofStatus = 'pending' | 'validating' | 'validated' | 'refused' | 'superseded' | 'ineligible';

export type RewardStatus = 'none' | 'pending' | 'paying' | 'paid' | 'failed';

export interface RelaySettings {
  firstTarget: number;
  /** `null` : pas de plafond, le relais monte sans fin. */
  finalTarget: number | null;
  increment: number;
  resetAfterMissedDays: number;
  playerCooldownDays: number;
}

export interface RelayState {
  currentTarget: number;
  streak: number;
  recordTarget: number | null;
  recordStreak: number;
  recordDay: string | null;
  lastValidatedDay: string | null;
  lastResetDay: string | null;
  completedDay: string | null;
  /** État d'avant la dernière remise à zéro du cron, tant qu'aucun palier n'a été validé depuis. */
  resetUndo: ResetUndo | null;
  /**
   * Remplace `lastValidatedDay` pour compter les jours manqués depuis une modification de la remise
   * à zéro (`rescheduleReset`) ; `null` sinon, et remis à `null` au palier validé suivant.
   */
  missedDaysFrom: string | null;
}

export interface ResetUndo {
  streak: number;
  currentTarget: number;
  lastResetDay: string | null;
}

export interface RelayReward {
  amount: number;
  status: RewardStatus;
  claimedAt: Date | null;
  paidAt: Date | null;
  error: string | null;
}

export interface RelayContribution {
  proofId: string;
  userId: string;
  day: string;
  target: number;
  reviewerId: string;
  validatedAt: Date;
  reward: RelayReward;
}

/** Seule la monnaie pour l'instant ; d'autres récompenses (boosters…) viendront s'ajouter ici. */
export interface MilestoneReward {
  money: number;
}

/** Palier de récompense collectif : la première fois que la cible est atteinte, chaque contributeur est récompensé. */
export interface RelayMilestone {
  target: number;
  reward: MilestoneReward;
}

export interface MilestonePayout {
  userId: string;
  reward: RelayReward;
}

export interface MilestoneAward {
  target: number;
  day: string;
  proofId: string;
  reachedAt: Date;
  /** Jour du récap posté qui l'a annoncé ; `null` tant qu'aucun récap ne l'a affiché. */
  recapDay: string | null;
  payouts: MilestonePayout[];
}

export interface ChallengeConfig extends RelaySettings {
  title: string;
  rules: string;
  unit: string;
  proofKinds: ProofKind[];
  recapTime: string;
  rewardAmount: number;
  allowSelfValidation: boolean;
  /** En plus de *Gérer le serveur* : ce rôle peut examiner les preuves des autres. */
  validatorRoleId: string | null;
  milestones: RelayMilestone[];
  /** Le bot supprime du fil tout message de membre sans pièce jointe acceptée ni lien. */
  proofOnlyThread: boolean;
}

export interface ChallengeDiscordLinks {
  channelId: string | null;
  headerMessageId: string | null;
  threadId: string | null;
  headerSyncedRevision: number;
  headerInvalidations: number;
  lastError: string | null;
}

export type RecapStatus = 'posting' | 'posted' | 'failed';

export interface ChallengeRecap {
  day: string | null;
  status: RecapStatus | null;
  claimedAt: Date | null;
  messageId: string | null;
  final: boolean;
}

export interface ChallengeMutable extends ChallengeConfig {
  status: ChallengeStatus;
  state: RelayState;
  contributions: RelayContribution[];
  milestoneAwards: MilestoneAward[];
  recap: ChallengeRecap;
  voidedLocks: string[];
  publishLeaseUntil: Date | null;
  publishedAt: Date | null;
  closedAt: Date | null;
}

export interface ChallengeRecord extends ChallengeMutable {
  id: string;
  kind: 'daily-relay';
  revision: number;
  discord: ChallengeDiscordLinks;
  createdAt: Date;
}

export interface ProofAttachment {
  url: string;
  name: string;
  kind: ProofKind;
}

export interface ProofRecord {
  id: string;
  challengeId: string;
  threadId: string;
  messageId: string;
  userId: string;
  postedAt: Date;
  day: string;
  attachments: ProofAttachment[];
  status: ProofStatus;
  reason: string | null;
  eligibleFrom: string | null;
  target: number | null;
  reviewerId: string | null;
  reviewedAt: Date | null;
  lockedAt: Date | null;
  lockToken: string | null;
  cardMessageId: string | null;
  cardSynced: boolean;
}

export type NewProof = Omit<ProofRecord, 'id'>;

export interface ChallengeStore {
  create(input: ChallengeMutable): Promise<ChallengeRecord>;
  get(id: string): Promise<ChallengeRecord | null>;
  findByThread(threadId: string): Promise<ChallengeRecord | null>;
  list(): Promise<ChallengeRecord[]>;
  /** Défis que le cron doit suivre : en cours de publication, publiés, avec une prime à verser, ou clos et pas encore à jour sur Discord. */
  listTracked(): Promise<ChallengeRecord[]>;
  /** Écriture conditionnelle : `null` si `revision` a bougé entre-temps. */
  replace(id: string, expectedRevision: number, next: ChallengeMutable): Promise<ChallengeRecord | null>;
  removeDraft(id: string): Promise<boolean>;
  /** Hors révision : les ids Discord ne décident d'aucune règle. */
  patchDiscord(id: string, patch: Partial<ChallengeDiscordLinks>): Promise<void>;
  /** Entête à refaire ; incrémente `headerInvalidations` pour qu'une confirmation déjà en vol ne l'efface pas. */
  invalidateHeader(id: string): Promise<void>;
  /** Marque l'entête à jour seulement si aucune invalidation n'est passée depuis `seenInvalidations`. */
  confirmHeader(id: string, revision: number, seenInvalidations: number): Promise<boolean>;
}

export interface ProofStore {
  /** Idempotent sur `messageId` : un message rejoué rend la preuve existante. */
  insert(proof: NewProof): Promise<{ proof: ProofRecord; created: boolean }>;
  get(id: string): Promise<ProofRecord | null>;
  listByChallenge(challengeId: string, statuses?: ProofStatus[]): Promise<ProofRecord[]>;
  listUnsyncedCards(challengeId: string): Promise<ProofRecord[]>;
  /**
   * Changement de statut conditionnel : `null` si la preuve n'est plus dans un des statuts `from`,
   * ou, quand `lockToken` est donné, si elle n'est plus tenue par ce verrou.
   */
  transition(id: string, from: ProofStatus[], patch: Partial<ProofRecord>, lockToken?: string | null): Promise<ProofRecord | null>;
  patchCard(id: string, patch: Pick<Partial<ProofRecord>, 'cardMessageId' | 'cardSynced'>): Promise<void>;
}

export interface MessageView {
  accent: number;
  blocks: string[];
  buttons: { id: string; label: string; style: 'success' | 'danger' }[];
}

export type MessageRemoval = 'deleted' | 'gone' | 'forbidden';

export interface ChallengeDiscordGateway {
  ensureChannel(preferredId: string | null): Promise<string>;
  postMessage(channelId: string, view: MessageView, nonce: string, replyTo?: string): Promise<string>;
  editMessage(channelId: string, messageId: string, view: MessageView): Promise<void>;
  /** Rend le fil existant si le message en a déjà un. */
  startThread(channelId: string, messageId: string, name: string): Promise<string>;
  /** Sans salon connu, la permission est lue au niveau du serveur ; `null` si Discord est injoignable. */
  canManageMessages(channelId: string | null): Promise<boolean | null>;
  /** `forbidden` sans appel à Discord quand la permission manque : pas de rafale de 403. */
  deleteMessage(channelId: string, messageId: string): Promise<MessageRemoval>;
  /** Message en texte brut, sans mention notifiée, supprimé après `ttlMs`. */
  postNotice(channelId: string, text: string, ttlMs: number): Promise<void>;
  discussionChannelId(): Promise<string | null>;
}

export interface ChallengeWallet {
  credit(userId: string, amount: number, reason: string): Promise<void>;
}

export type ChallengeLogger = (level: 'info' | 'warning' | 'error', title: string, message: string) => Promise<void>;

export interface ChallengeDeps {
  challenges: ChallengeStore;
  proofs: ProofStore;
  discord: ChallengeDiscordGateway;
  wallet: ChallengeWallet;
  log: ChallengeLogger;
  now: () => Date;
}
