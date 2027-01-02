import { randomBytes } from 'node:crypto';
import type { PanelFile } from '../../../shared/discord/panel-messages';
import type { UploadedBanner } from './announcement-banner';

export const ANNOUNCEMENT_DRAFT_TTL_MS = 30 * 60_000;

export type DraftBanner =
  | { kind: 'none' }
  | { kind: 'default'; file: string }
  | { kind: 'upload'; attachment: UploadedBanner }
  | { kind: 'ready'; file: PanelFile };

export interface AnnouncementDraft {
  id: string;
  userId: string;
  guildId: string;
  channelId: string;
  templateId: string;
  title: string;
  body: string;
  buttonId: string | null;
  buttonLabel: string;
  banner: DraftBanner;
  notes: string[];
  expiresAt: number;
}

export type NewAnnouncementDraft = Omit<AnnouncementDraft, 'id' | 'expiresAt' | 'notes'>;

export interface AnnouncementBatch {
  id: string;
  userId: string;
  guildId: string;
  channelId: string;
  items: AnnouncementDraft[];
  publishedUrls: (string | null)[];
  notes: string[];
  expiresAt: number;
}

export class DraftStore<T extends { id: string; expiresAt: number }> {
  private readonly drafts = new Map<string, T>();

  constructor(private readonly now: () => number = Date.now) {}

  add(input: Omit<T, 'id' | 'expiresAt'>): T {
    this.sweep();
    const draft = { ...input, id: randomBytes(9).toString('base64url'), expiresAt: this.now() + ANNOUNCEMENT_DRAFT_TTL_MS } as T;
    this.drafts.set(draft.id, draft);
    return draft;
  }

  get(id: string): T | null {
    const draft = this.drafts.get(id);
    if (!draft) return null;
    if (draft.expiresAt <= this.now()) {
      this.drafts.delete(id);
      return null;
    }
    return draft;
  }

  /** Retire le brouillon avant l'envoi : un double clic sur « Publier » ne trouve plus rien à publier. */
  take(id: string): T | null {
    const draft = this.get(id);
    if (draft) this.drafts.delete(id);
    return draft;
  }

  restore(draft: T): void {
    this.drafts.set(draft.id, { ...draft, expiresAt: this.now() + ANNOUNCEMENT_DRAFT_TTL_MS });
  }

  delete(id: string): void {
    this.drafts.delete(id);
  }

  private sweep(): void {
    const now = this.now();
    for (const [id, draft] of this.drafts) if (draft.expiresAt <= now) this.drafts.delete(id);
  }
}

export class AnnouncementDraftStore extends DraftStore<AnnouncementDraft> {
  create(input: NewAnnouncementDraft): AnnouncementDraft {
    return this.add({ ...input, notes: [] });
  }
}
