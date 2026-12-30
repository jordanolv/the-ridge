export const EXPEDITION_CATEGORIES = ['sentier', 'falaise', 'sommet'] as const;
export type ExpeditionCategory = (typeof EXPEDITION_CATEGORIES)[number];

/** Mêmes raretés que la collection de montagnes, redéclarées pour rester importables par l'Activity. */
export const EXPEDITION_RARITIES = ['common', 'rare', 'epic', 'legendary'] as const;
export type MountainRarity = (typeof EXPEDITION_RARITIES)[number];

export const isExpeditionCategory = (value: unknown): value is ExpeditionCategory =>
  typeof value === 'string' && (EXPEDITION_CATEGORIES as readonly string[]).includes(value);

export interface ExpeditionCategoryMeta {
  id: ExpeditionCategory;
  label: string;
  emoji: string;
  color: number;
}

export const EXPEDITION_CATEGORY_META: Record<ExpeditionCategory, ExpeditionCategoryMeta> = {
  sentier: { id: 'sentier', label: 'Sentier', emoji: '🥾', color: 0x57b36b },
  falaise: { id: 'falaise', label: 'Falaise', emoji: '🧗', color: 0x4db2f0 },
  sommet: { id: 'sommet', label: 'Sommet', emoji: '🏔️', color: 0xb48cf2 },
};

export interface ExpeditionCategoryRules {
  durationMinutes: number;
  /** Poids relatifs ; une rareté à 0 n'est jamais tirée dans cette catégorie. */
  rarityWeights: Record<MountainRarity, number>;
  fragments: { min: number; max: number };
  boosterChancePercent: number;
  /** Tarif en RC, débité au départ seulement sur le bot de test (`EXPEDITION_TEST_DEBIT`). */
  proposedPrice: number;
}

export type ExpeditionRules = Record<ExpeditionCategory, ExpeditionCategoryRules>;

export const DEFAULT_EXPEDITION_RULES: ExpeditionRules = {
  sentier: {
    durationMinutes: 4 * 60,
    rarityWeights: { common: 80, rare: 20, epic: 0, legendary: 0 },
    fragments: { min: 2, max: 4 },
    boosterChancePercent: 3,
    proposedPrice: 10,
  },
  falaise: {
    durationMinutes: 8 * 60,
    rarityWeights: { common: 30, rare: 50, epic: 20, legendary: 0 },
    fragments: { min: 4, max: 8 },
    boosterChancePercent: 8,
    proposedPrice: 20,
  },
  sommet: {
    durationMinutes: 24 * 60,
    rarityWeights: { common: 0, rare: 25, epic: 55, legendary: 20 },
    fragments: { min: 10, max: 16 },
    boosterChancePercent: 20,
    proposedPrice: 50,
  },
};

export interface ExpeditionDraw {
  mountainId: string;
  rarity: MountainRarity;
  /** Nouvelle au moment du tirage ; le retour relit la collection. */
  isNew: boolean;
  fragments: number;
  booster: boolean;
}

/** `paying` : l'emplacement est pris, le débit n'est pas encore confirmé ; rien ne part tant qu'il ne l'est pas. */
export type ExpeditionRunStatus = 'paying' | 'active' | 'settled' | 'cancelled';
export type ExpeditionCancelReason = 'funds' | 'abandoned';

export type ExpeditionPublishStatus = 'pending' | 'publishing' | 'published' | 'skipped' | 'failed';

export interface ExpeditionRun {
  runId: string;
  guildId: string;
  userId: string;
  category: ExpeditionCategory;
  startedAt: Date;
  endsAt: Date;
  draw: ExpeditionDraw;
  status: ExpeditionRunStatus;
  /** RC débités au départ, 0 quand le débit est coupé. */
  price: number;
  paidAt: Date | null;
  /** Débit inscrit au journal économie (`burn`). */
  paymentLogged: boolean;
  cancelReason: ExpeditionCancelReason | null;
  cancelledAt: Date | null;
  /** Montagne entrée dans la collection au retour : figé une fois, un rejeu ne le change plus. */
  arrivedNew: boolean | null;
  settledAt: Date | null;
  publishStatus: ExpeditionPublishStatus | null;
  publishAttempts: number;
  publishLeaseUntil: Date | null;
  firstPublishAttemptAt: Date | null;
  /** Une tentative a peut-être atteint Discord : la fenêtre du `nonce` court depuis la première, quoi qu'il arrive ensuite. */
  publishReachedDiscord: boolean;
  nextAttemptAt: Date | null;
  publishChannelId: string | null;
  publishedMessageId: string | null;
  publishError: string | null;
}

export type ExpeditionPublicationOutcome =
  | { status: 'published'; channelId: string; messageId: string }
  | { status: 'pending'; channelId: string | null; nextAttemptAt: Date; error: string; reachedDiscord: boolean }
  | { status: 'skipped' | 'failed'; channelId: string | null; error: string };

export const EXPEDITION_PRIVATE_TTL_MS = 10_000;
