import { ContainerBuilder, MessageFlags, TextDisplayBuilder, type BaseMessageOptions, type InteractionEditReplyOptions, type MessageCreateOptions } from 'discord.js';
import { referencedBannerFiles, withoutBanners } from '../../../shared/discord/banners';

export type RefugeTopLevelComponent = NonNullable<BaseMessageOptions['components']>[number];

/** Un résultat d'action, privé ou public. `componentsV2` : tout le contenu est dans `components`. */
export interface RefugeCard {
  content?: string;
  embeds?: BaseMessageOptions['embeds'];
  files?: BaseMessageOptions['files'];
  components?: RefugeTopLevelComponent[];
  componentsV2?: boolean;
}

const NO_MENTIONS = { parse: [] };

export const textCard = (content: string): RefugeCard => ({ content });

export function privateReply(card: RefugeCard): InteractionEditReplyOptions {
  if (card.componentsV2) return { components: card.components ?? [], files: card.files, flags: MessageFlags.IsComponentsV2, allowedMentions: NO_MENTIONS };
  return { content: card.content, embeds: card.embeds ?? [], files: card.files, components: card.components ?? [], allowedMentions: NO_MENTIONS };
}

export function withoutBannerFiles(card: RefugeCard): RefugeCard | null {
  if (!card.componentsV2 || !card.files?.length || !card.components?.length) return null;
  const containers = card.components.filter((component): component is ContainerBuilder => component instanceof ContainerBuilder);
  const bannerFiles = referencedBannerFiles(containers);
  if (bannerFiles.length === 0) return null;

  const bannerNames = new Set(bannerFiles.map(file => file.name));
  const remainingFiles = card.files.filter(file => {
    if (typeof file === 'object' && file !== null && 'name' in file && typeof file.name === 'string') {
      return !bannerNames.has(file.name);
    }
    return true;
  });

  const components = card.components.map(component => (component instanceof ContainerBuilder ? withoutBanners([component])[0] : component));
  return {
    ...card,
    components,
    files: remainingFiles.length > 0 ? remainingFiles : undefined,
  };
}

export const shareNote = (channelId: string) => `-# 📣 Partagé dans <#${channelId}>`;

/** Ajoute la mention du salon d'écho sans renvoyer les pièces jointes déjà publiées. */
export function withShareNote(card: RefugeCard, channelId: string): InteractionEditReplyOptions {
  const note = shareNote(channelId);
  if (card.componentsV2) {
    return { components: [...(card.components ?? []), new TextDisplayBuilder().setContent(note)], flags: MessageFlags.IsComponentsV2, allowedMentions: NO_MENTIONS };
  }
  return { content: [card.content, note].filter(Boolean).join('\n'), allowedMentions: NO_MENTIONS };
}

export function publicMessage(card: RefugeCard, headline: string, extraRows: RefugeTopLevelComponent[] = []): MessageCreateOptions {
  if (card.componentsV2) {
    return {
      components: [new TextDisplayBuilder().setContent(headline), ...(card.components ?? []), ...extraRows],
      files: card.files,
      flags: MessageFlags.IsComponentsV2,
      allowedMentions: NO_MENTIONS,
    };
  }
  return {
    content: [headline, card.content].filter(Boolean).join('\n'),
    embeds: card.embeds,
    files: card.files,
    components: [...(card.components ?? []), ...extraRows],
    allowedMentions: NO_MENTIONS,
  };
}
