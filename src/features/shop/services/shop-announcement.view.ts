import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder,
  MediaGalleryBuilder, MessageCreateOptions, MessageFlags, TextDisplayBuilder,
} from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { SKINS } from '../../../shared/ascension/skins';
import { rc } from '../../../shared/economy/currency';
import { ShopItem } from '../catalog';
import { renderSkinPreview } from './shop-announcement.renderer';

export function announcementView(items: ShopItem[], expiresAt: Date): MessageCreateOptions {
  const files: AttachmentBuilder[] = [];
  const gallery = new MediaGalleryBuilder();
  const container = new ContainerBuilder().setAccentColor(0xffda80);
  const title = items.length === 1 ? 'Nouveauté' : 'Nouveautés';
  const lines = items.map(item => {
    const skin = SKINS.find(s => s.id === item.ascensionSkin);
    if (skin) {
      const name = `skin-${skin.id}.png`;
      files.push(new AttachmentBuilder(renderSkinPreview(skin, item.price), { name }));
      gallery.addItems(media => media.setURL(`attachment://${name}`).setDescription(`${skin.name} de face et de dos`));
    }
    const duration = item.durationDays ? ` · ${item.durationDays} jours` : item.ascensionSkin || item.cardTheme ? ' · à vie' : '';
    return `**${item.label}** · ${item.price} ${rc()}${duration}\n${item.description}`;
  });
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`## 🛒 ${title} en boutique\n${lines.join('\n\n')}`));
  if (files.length) container.addMediaGalleryComponents(gallery);
  container.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(activityLaunchButtonId('shop')).setLabel('Ouvrir la boutique').setStyle(ButtonStyle.Primary),
  ));
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# Disparaît <t:${Math.floor(expiresAt.getTime() / 1000)}:R>`));
  return { flags: MessageFlags.IsComponentsV2, components: [container], files, allowedMentions: { parse: [] } };
}
