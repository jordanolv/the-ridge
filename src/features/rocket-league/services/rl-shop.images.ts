import { PrimeApi, ShopLine } from '../rocket-league.types';

const MAX_ENTRIES = 120;
const DOWNLOAD_TIMEOUT_MS = 8000;
const PARALLEL_DOWNLOADS = 6;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface ShopImageSource {
  imagesFor(lines: ShopLine[]): Promise<(Buffer | null)[]>;
}

export async function mapLimit<T, R>(values: T[], limit: number, task: (value: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(values.length);
  let next = 0;
  const worker = async () => {
    while (next < values.length) {
      const index = next++;
      results[index] = await task(values[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, worker));
  return results;
}

export class ShopImages implements ShopImageSource {
  private readonly cache = new Map<string, Promise<Buffer | null>>();

  constructor(private readonly prime: PrimeApi | null, private readonly fetchImpl: FetchLike = fetch) {}

  imagesFor(lines: ShopLine[]): Promise<(Buffer | null)[]> {
    return mapLimit(lines, PARALLEL_DOWNLOADS, (line) => this.imageFor(line));
  }

  private imageFor(line: ShopLine): Promise<Buffer | null> {
    if (line.imageUrl?.startsWith('https://')) return this.cached(line.imageUrl, () => this.download(line.imageUrl!));
    if (line.productId && this.prime) {
      const { productId, paintId } = line;
      return this.cached(`thumbnail:${productId}:${paintId ?? 0}`, () => this.prime!.getProductThumbnail(productId, paintId));
    }
    return Promise.resolve(null);
  }

  private cached(key: string, load: () => Promise<Buffer | null>): Promise<Buffer | null> {
    const hit = this.cache.get(key);
    if (hit) return hit;
    const image = load().catch(() => null);
    image.then((result) => result === null && this.cache.delete(key));
    this.cache.set(key, image);
    if (this.cache.size > MAX_ENTRIES) this.cache.delete(this.cache.keys().next().value!);
    return image;
  }

  private async download(url: string): Promise<Buffer | null> {
    const response = await this.fetchImpl(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
    const type = response.headers.get('content-type') ?? '';
    const length = Number(response.headers.get('content-length') ?? 0);
    if (!response.ok || !type.startsWith('image/') || length > MAX_IMAGE_BYTES) return null;
    const image = Buffer.from(await response.arrayBuffer());
    return image.length <= MAX_IMAGE_BYTES ? image : null;
  }
}
