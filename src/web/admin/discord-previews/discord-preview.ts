import type { ContainerBuilder, EmbedBuilder, JSONEncodable } from 'discord.js';
import type { BannerId } from '../../../shared/discord/banners';
import type { PanelFile } from '../../../shared/discord/panel-messages';
import type { DiscordPreviewMentions } from './discord-previews.types';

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

export const SAMPLE_MENTIONS: DiscordPreviewMentions = {
  users: {
    '410000000000000001': 'Lyra',
    '410000000000000002': 'Sherpa_Max',
    '410000000000000003': 'Névé',
    '410000000000000004': 'Cordée',
  },
  channels: {
    '420000000000000001': '🕹️・jeux',
    '420000000000000002': '🔊 Feu de camp',
    '420000000000000003': '🔊 La Cordée',
  },
  roles: {},
};

export const [LYRA, MAX, NEVE, CORDEE] = Object.keys(SAMPLE_MENTIONS.users);
export const [GAMES_CHANNEL, CAMPFIRE_CHANNEL, ROPE_CHANNEL] = Object.keys(SAMPLE_MENTIONS.channels);
