import { HttpError } from '../../../lib/http';

export const SUBMIT_RETRY_DELAYS_MS = [1_000, 3_000];

/** Coupure réseau ou serveur indisponible : un renvoi a une chance de passer. Une requête refusée (4xx) non. */
export const isTransientFailure = (error: unknown) => !(error instanceof HttpError) || error.status >= 500 || error.status === 408 || error.status === 429;

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export async function withRetries<T>(attempt: () => Promise<T>, delays: readonly number[] = SUBMIT_RETRY_DELAYS_MS, wait: (ms: number) => Promise<void> = sleep): Promise<T> {
  for (let tries = 0; ; tries++) {
    try {
      return await attempt();
    } catch (error) {
      if (tries >= delays.length || !isTransientFailure(error)) throw error;
      await wait(delays[tries]);
    }
  }
}
