import { readFileSync } from 'node:fs';
import type { PanelFile } from '../../../shared/discord/panel-messages';
import { announcementBannerPath } from './announcement-templates';

export const ANNOUNCEMENT_BANNER_MAX_BYTES = 8 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 15_000;

const FORMATS = [
  { extension: 'png', matches: (data: Buffer) => data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { extension: 'jpg', matches: (data: Buffer) => data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff },
  { extension: 'gif', matches: (data: Buffer) => data.subarray(0, 4).toString('latin1') === 'GIF8' },
  { extension: 'webp', matches: (data: Buffer) => data.subarray(0, 4).toString('latin1') === 'RIFF' && data.subarray(8, 12).toString('latin1') === 'WEBP' },
] as const;

export const BANNER_FORMATS_LABEL = 'PNG, JPEG, WebP ou GIF';

export interface UploadedBanner {
  url: string;
  size: number;
  contentType: string | null;
}

export type BannerRefusal = 'too-large' | 'not-image';

export function uploadedBannerRefusal(attachment: UploadedBanner): BannerRefusal | null {
  if (attachment.size > ANNOUNCEMENT_BANNER_MAX_BYTES) return 'too-large';
  if (attachment.contentType && !attachment.contentType.startsWith('image/')) return 'not-image';
  return null;
}

/** Le type annoncé par Discord vient du client : seul le contenu du fichier fait foi. */
export function bannerFromBytes(data: Buffer): PanelFile | null {
  if (data.length === 0 || data.length > ANNOUNCEMENT_BANNER_MAX_BYTES) return null;
  const format = FORMATS.find(candidate => candidate.matches(data));
  return format ? { name: `banniere.${format.extension}`, data } : null;
}

const DISCORD_CDN_HOSTS = ['cdn.discordapp.com', 'media.discordapp.net'];

export async function downloadBanner(url: string, fetchImpl: typeof fetch = fetch): Promise<Buffer> {
  const { protocol, hostname } = new URL(url);
  if (protocol !== 'https:' || !DISCORD_CDN_HOSTS.includes(hostname)) throw new Error(`hôte refusé : ${hostname}`);
  const response = await fetchImpl(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

const defaults = new Map<string, PanelFile | null>();

export function defaultBanner(file: string, onError: (error: unknown) => void = () => {}): PanelFile | null {
  if (!defaults.has(file)) {
    try {
      defaults.set(file, { name: `banniere-${file}`, data: readFileSync(announcementBannerPath(file)) });
    } catch (error) {
      defaults.set(file, null);
      onError(error);
    }
  }
  return defaults.get(file) ?? null;
}
