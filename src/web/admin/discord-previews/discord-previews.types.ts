/** Contrat de `GET /api/activity/admin/discord-previews`, importé tel quel par le front : JSON brut de l'API Discord. */
export interface DiscordPreviewAttachment {
  name: string;
  url: string;
}

export interface DiscordPreviewMessage {
  componentsV2: boolean;
  components: unknown[];
  embeds: unknown[];
  attachments: DiscordPreviewAttachment[];
}

export interface DiscordPreviewMentions {
  users: Record<string, string>;
  channels: Record<string, string>;
  roles: Record<string, string>;
}

export interface DiscordPreview {
  id: string;
  label: string;
  location: string;
  trigger: string;
  banner: string | null;
  messages: DiscordPreviewMessage[];
}

export interface DiscordPreviewsView {
  now: string;
  mentions: DiscordPreviewMentions;
  previews: DiscordPreview[];
}
