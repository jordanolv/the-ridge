import {
  PrimeApi,
  PrimePaint,
  PrimeProduct,
  PrimeScheduledTournament,
  PrimeShop,
  PrimeShopCatalogue,
} from '../rocket-league.types';
import { PrimePlayerSkills, PrimePlayersApi, PrimeResolvedUser, PrimeStat } from '../rl-ranks.types';
import { PRIME_BASE_URL, PRIME_TIMEOUT_MS } from '../rocket-league.constants';

export class PrimeError extends Error {
  constructor(readonly route: string, readonly status: number | null, readonly type: string) {
    super(`Prime ${route} : ${status === null ? 'pas de réponse' : `HTTP ${status}`} (${type})`);
    this.name = 'PrimeError';
  }
}

export function primeToken(env: NodeJS.ProcessEnv = process.env): string | null {
  const token = env.PRIME_API_TOKEN?.trim();
  return token ? token : null;
}

export function describePrimeError(error: unknown, token: string | null): string {
  const raw = error instanceof PrimeError
    ? error.message
    : error instanceof Error ? `${error.name} : ${error.message}` : String(error);
  return token ? raw.split(token).join('[jeton masqué]') : raw;
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export const epicPlayerId = (accountId: string) => `Epic|${accountId}|0`;

export class PrimeHttpClient implements PrimeApi, PrimePlayersApi {
  constructor(private readonly token: string, private readonly fetchImpl: FetchLike = fetch) {}

  private async send(route: string, body: object): Promise<Response> {
    try {
      return await this.fetchImpl(`${PRIME_BASE_URL}/${route}`, {
        method: 'QUERY',
        headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(PRIME_TIMEOUT_MS),
      });
    } catch (error) {
      const type = error instanceof Error && error.name === 'TimeoutError' ? 'TimedOut' : 'NetworkError';
      throw new PrimeError(route, null, type);
    }
  }

  private async query<T>(route: string, body: object): Promise<T> {
    const response = await this.send(route, body);
    const payload = await response.json().catch(() => null) as { Result?: T; Error?: { Type?: string } } | null;
    if (payload?.Error) throw new PrimeError(route, response.status, payload.Error.Type || 'Error');
    if (!response.ok) throw new PrimeError(route, response.status, 'HttpError');
    if (!payload?.Result) throw new PrimeError(route, response.status, 'InvalidResponse');
    return payload.Result;
  }

  async getSchedule(region: string): Promise<PrimeScheduledTournament[]> {
    const result = await this.query<{ Schedules?: PrimeScheduledTournament[] }>('Tournaments/Search/GetSchedule', { Region: region });
    if (!Array.isArray(result.Schedules)) throw new PrimeError('Tournaments/Search/GetSchedule', 200, 'InvalidResponse');
    return result.Schedules;
  }

  async getStandardShops(): Promise<PrimeShop[]> {
    return (await this.query<{ Shops?: PrimeShop[] }>('Shops/GetStandardShops', {})).Shops ?? [];
  }

  async getShopCatalogue(shopIds: number[]): Promise<PrimeShopCatalogue[]> {
    return (await this.query<{ Catalogues?: PrimeShopCatalogue[] }>('Shops/GetShopCatalogue', { ShopIDs: shopIds })).Catalogues ?? [];
  }

  async getProducts(productIds: number[]): Promise<PrimeProduct[]> {
    return (await this.query<{ Products?: PrimeProduct[] }>('Products/GetProducts', { ProductIDs: productIds })).Products ?? [];
  }

  async getPaints(): Promise<PrimePaint[]> {
    return (await this.query<{ Paints?: PrimePaint[] }>('Databases/GetPaints', {})).Paints ?? [];
  }

  async getProductThumbnail(productId: number, paintId: number | null): Promise<Buffer | null> {
    const response = await this.send('Products/GetProductThumbnail', { ProductID: productId, ...(paintId ? { PaintID: paintId } : {}) });
    if (!response.ok || !response.headers.get('content-type')?.startsWith('image/')) return null;
    return Buffer.from(await response.arrayBuffer());
  }

  async resolveUser(name: string): Promise<PrimeResolvedUser | null> {
    try {
      const result = await this.query<PrimeResolvedUser>('Resolver/ResolveUser', { User: name });
      return typeof result.AccountID === 'string' && result.AccountID ? result : null;
    } catch (error) {
      if (error instanceof PrimeError && error.type === 'InvalidPlayer') return null;
      throw error;
    }
  }

  async getPlayersSkills(playerIds: string[]): Promise<PrimePlayerSkills[]> {
    const result = await this.query<{ Players?: PrimePlayerSkills[] }>('Skills/GetPlayersSkills', { PlayerIDs: playerIds });
    return Array.isArray(result.Players) ? result.Players : [];
  }

  async getStatValue(playerId: string, stat: PrimeStat): Promise<number | null> {
    const result = await this.query<{ Value?: number | string; bHasValue?: boolean }>('Stats/GetStatLeaderboardValueForUser', { PlayerID: playerId, Stat: stat });
    if (result.bHasValue === false) return 0;
    const value = Number(result.Value);
    return Number.isFinite(value) ? value : null;
  }
}
