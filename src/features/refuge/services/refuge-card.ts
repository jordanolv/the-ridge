import { MessageFlags, TextDisplayBuilder, type BaseMessageOptions, type InteractionEditReplyOptions, type MessageCreateOptions } from 'discord.js';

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
