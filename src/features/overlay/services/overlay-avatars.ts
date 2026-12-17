import { createHmac, randomBytes } from 'crypto';

export type AvatarDownload = (url: string) => Promise<Buffer | null>;

export interface AvatarLimits {
  keys: number;
  images: number;
}

const LIMITS: AvatarLimits = { keys: 512, images: 128 };
const KEY_PATTERN = /^[A-Za-z0-9_-]{22}$/;

function remember<V>(map: Map<string, V>, key: string, value: V, max: number): void {
  map.delete(key);
  map.set(key, value);
  if (map.size > max) map.delete(map.keys().next().value!);
}

export class OverlayAvatars {
  private readonly urls = new Map<string, string>();
  private readonly images = new Map<string, Buffer>();
  private readonly inflight = new Map<string, Promise<Buffer | null>>();

  constructor(
    private readonly download: AvatarDownload,
    private readonly limits: AvatarLimits = LIMITS,
    private readonly secret: Buffer = randomBytes(32),
  ) {}

  keyFor(url: string | null): string | null {
    if (!url) return null;
    const key = createHmac('sha256', this.secret).update(url).digest('base64url').slice(0, 22);
    remember(this.urls, key, url, this.limits.keys);
    return key;
  }

  async image(key: string): Promise<Buffer | null> {
    if (!KEY_PATTERN.test(key)) return null;
    const cached = this.images.get(key);
    if (cached) {
      remember(this.images, key, cached, this.limits.images);
      return cached;
    }
    const url = this.urls.get(key);
    if (!url) return null;
    let pending = this.inflight.get(key);
    if (!pending) {
      pending = this.download(url)
        .catch(() => null)
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, pending);
    }
    const image = await pending;
    if (image) remember(this.images, key, image, this.limits.images);
    return image;
  }
}
