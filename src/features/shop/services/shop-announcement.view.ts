import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageCreateOptions,
} from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { SKINS } from '../../../shared/ascension/skins';
import { ShopItem } from '../catalog';
import { renderSkinDuoPreview, renderSkinPreview, type AnnouncedSkin } from './shop-announcement.renderer';

function skinImage(entries: readonly AnnouncedSkin[]): AttachmentBuilder {
  const [first, second] = entries;
  return second
    ? new AttachmentBuilder(renderSkinDuoPreview([first, second]), { name: `skins-${first.skin.id}-${second.skin.id}.png` })
    : new AttachmentBuilder(renderSkinPreview(first.skin, first.price), { name: `skin-${first.skin.id}.png` });
}

export function announcementView(items: ShopItem[]): MessageCreateOptions {
  const skins = items.flatMap(item => SKINS.filter(skin => skin.id === item.ascensionSkin).map(skin => ({ skin, price: item.price })));
  const files: AttachmentBuilder[] = [];
  for (let i = 0; i < skins.length; i += 2) files.push(skinImage(skins.slice(i, i + 2)));
  const title = items.length === 1 ? '🛒 Nouveauté en boutique' : '🛒 Nouveautés en boutique';
  const embeds = files.map((file, i) => {
    const embed = new EmbedBuilder().setImage(`attachment://${file.name}`);
    return i === 0 ? embed.setTitle(title) : embed;
  });
  const components = [new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(activityLaunchButtonId('shop')).setLabel('Ouvrir la boutique').setStyle(ButtonStyle.Primary),
  )];
  return { embeds, components, files, allowedMentions: { parse: [] } };
}
