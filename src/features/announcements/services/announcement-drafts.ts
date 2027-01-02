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

export class AnnouncementDraftStore {
  private readonly drafts = new Map<string, AnnouncementDraft>();

  constructor(private readonly now: () => number = Date.now) {}

  create(input: NewAnnouncementDraft): AnnouncementDraft {
    this.sweep();
    const draft: AnnouncementDraft = { ...input, id: randomBytes(9).toString('base64url'), notes: [], expiresAt: this.now() + ANNOUNCEMENT_DRAFT_TTL_MS };
    this.drafts.set(draft.id, draft);
    return draft;
  }

  get(id: string): AnnouncementDraft | null {
    const draft = this.drafts.get(id);
    if (!draft) return null;
    if (draft.expiresAt <= this.now()) {
      this.drafts.delete(id);
      return null;
    }
    return draft;
  }

  /** Retire le brouillon avant l'envoi : un double clic sur « Publier » ne trouve plus rien à publier. */
  take(id: string): AnnouncementDraft | null {
    const draft = this.get(id);
    if (draft) this.drafts.delete(id);
    return draft;
  }

  restore(draft: AnnouncementDraft): void {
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
