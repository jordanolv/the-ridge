import type { ContainerBuilder, EmbedBuilder, JSONEncodable } from 'discord.js';
import type { BannerId } from '../../../shared/discord/banners';
import type { PanelFile } from '../../../shared/discord/panel-messages';

export interface DiscordPreviewDraftMessage {
  components?: readonly (ContainerBuilder | JSONEncodable<unknown>)[];
  componentsV2?: boolean;
  embeds?: readonly EmbedBuilder[];
  files?: readonly PanelFile[];
}

export interface DiscordPreviewContext {
  now: Date;
}

/**
 * Un message tel que le bot l'enverrait, construit par ses vrais modèles avec des données d'exemple.
 * Les fichiers rendus (bannières, images générées) sont servis par l'API à côté du JSON.
 */
export interface DiscordPreviewDefinition {
  id: string;
  label: string;
  location: string;
  trigger: string;
  banner: BannerId | null;
  build: (context: DiscordPreviewContext) => Promise<DiscordPreviewDraftMessage[]>;
}

export const defineDiscordPreview = (definition: DiscordPreviewDefinition): DiscordPreviewDefinition => definition;
