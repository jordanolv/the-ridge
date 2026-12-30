import type { TcgIllustrationProviderStatus } from '../tcg-illustration.types';

export interface TcgIllustrationReference {
  data: Buffer;
  contentType: string;
}

export interface TcgIllustrationRequest {
  key: string;
  prompt: string;
  references: TcgIllustrationReference[];
  aspectRatio: string;
  imageSize: string;
}

export interface TcgIllustrationUsage {
  promptTokens: number;
  imageTokens: number;
  textTokens: number;
}

export interface TcgIllustrationResult {
  key: string;
  image: TcgIllustrationReference | null;
  error: string | null;
  usage: TcgIllustrationUsage | null;
}

export const TCG_ILLUSTRATION_BATCH_STATES = ['pending', 'running', 'succeeded', 'failed', 'cancelled', 'expired'] as const;
export type TcgIllustrationBatchState = (typeof TCG_ILLUSTRATION_BATCH_STATES)[number];

export const isFinishedBatchState = (state: TcgIllustrationBatchState) => state !== 'pending' && state !== 'running';

export interface TcgIllustrationBatchStatus {
  state: TcgIllustrationBatchState;
  results: TcgIllustrationResult[] | null;
  error: string | null;
}

export class TcgIllustrationProviderError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
  }
}

export interface TcgIllustrationProvider {
  readonly status: TcgIllustrationProviderStatus;
  createBatch(input: { displayName: string; model: string; requests: TcgIllustrationRequest[] }): Promise<{ name: string }>;
  /** Retrouve un lot déjà créé chez le fournisseur : une création dont la réponse s'est perdue n'est jamais refaite. */
  findBatch(displayName: string): Promise<string | null>;
  getBatch(name: string, keys: readonly string[]): Promise<TcgIllustrationBatchStatus>;
  cancelBatch(name: string): Promise<void>;
}

/** Taille d'un lot inline sous la limite de 20 Mo de la Batch API, base64 compris. */
export const TCG_ILLUSTRATION_INLINE_BUDGET_BYTES = 18 * 1024 * 1024;
export const TCG_ILLUSTRATION_REQUESTS_PER_BATCH = 50;

export const illustrationRequestBytes = (prompt: string, referenceSizes: readonly number[]) =>
  2048 + Buffer.byteLength(prompt) + referenceSizes.reduce((sum, size) => sum + Math.ceil(size / 3) * 4, 0);

export const unavailableIllustrationProvider: TcgIllustrationProvider = {
  status: { name: 'none', ready: false, billable: false },
  createBatch: async () => {
    throw new TcgIllustrationProviderError('Aucun fournisseur d’illustrations configuré', null);
  },
  findBatch: async () => null,
  getBatch: async () => ({ state: 'failed', results: null, error: 'Aucun fournisseur d’illustrations configuré' }),
  cancelBatch: async () => undefined,
};
