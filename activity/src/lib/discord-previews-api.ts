import { useEffect, useState } from 'react';
import type { DiscordPreviewAttachment, DiscordPreviewsView } from '../../../src/web/admin/discord-previews/discord-previews.types';
import { getJson, HttpError } from './http';
import type { Session } from './session';

const SAMPLE_BANNERS = import.meta.glob<string>('../../../assets/banners/*.jpg', { query: '?url', import: 'default' });

async function sampleBannerUrl(attachmentName: string): Promise<string | null> {
  const id = attachmentName.replace(/(-[0-9a-f]{10})?\.jpg$/, '');
  return (await SAMPLE_BANNERS[`../../../assets/banners/${id}.jpg`]?.()) ?? null;
}

export async function fetchDiscordPreviews(session: Session): Promise<DiscordPreviewsView> {
  if (session.mode === 'preview') return (await import('./discord-previews-sample.json')).default as DiscordPreviewsView;
  return getJson<DiscordPreviewsView>('/api/activity/admin/discord-previews', session.accessToken);
}

async function attachmentObjectUrl(session: Session, attachment: DiscordPreviewAttachment): Promise<string | null> {
  if (session.mode === 'preview') return sampleBannerUrl(attachment.name);
  const response = await fetch(attachment.url, { headers: { Authorization: `Bearer ${session.accessToken}` } });
  if (!response.ok) throw new HttpError(response.status, attachment.url);
  return URL.createObjectURL(await response.blob());
}

/** Pièces jointes des aperçus, chargées avec le jeton admin : une balise `<img>` ne peut pas l'envoyer. */
export function useAttachmentUrls(session: Session, attachments: readonly DiscordPreviewAttachment[]): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = attachments.map(attachment => attachment.url).join('|');

  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    Promise.all(attachments.map(async attachment => [attachment.name, await attachmentObjectUrl(session, attachment).catch(() => null)] as const)).then(entries => {
      const resolved = Object.fromEntries(entries.filter((entry): entry is readonly [string, string] => entry[1] !== null));
      if (session.mode !== 'preview') created.push(...Object.values(resolved));
      if (cancelled) created.forEach(url => URL.revokeObjectURL(url));
      else setUrls(resolved);
    });
    return () => {
      cancelled = true;
      created.forEach(url => URL.revokeObjectURL(url));
    };
  }, [key, session]);

  return urls;
}
