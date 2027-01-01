import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageCreateOptions,
} from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { SKINS } from '../../../shared/ascension/skins';
import { ShopItem } from '../catalog';
import { renderSkinPreview } from './shop-announcement.renderer';

export function announcementView(items: ShopItem[]): MessageCreateOptions {
  const files: AttachmentBuilder[] = [];
  const embeds: EmbedBuilder[] = [];
  const title = items.length === 1 ? '🛒 Nouveauté en boutique' : '🛒 Nouveautés en boutique';
  for (const item of items) {
    const skin = SKINS.find(s => s.id === item.ascensionSkin);
    if (skin) {
      const name = `skin-${skin.id}.png`;
      files.push(new AttachmentBuilder(renderSkinPreview(skin, item.price), { name }));
      const embed = new EmbedBuilder().setImage(`attachment://${name}`);
      if (embeds.length === 0) embed.setTitle(title);
      embeds.push(embed);
    }
  }
  const components = [new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(activityLaunchButtonId('shop')).setLabel('Ouvrir la boutique').setStyle(ButtonStyle.Primary),
  )];
  return { embeds, components, files, allowedMentions: { parse: [] } };
}
