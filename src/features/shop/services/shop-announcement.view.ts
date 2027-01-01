import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageCreateOptions,
} from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { SKINS } from '../../../shared/ascension/skins';
import { rc } from '../../../shared/economy/currency';
import { ShopItem } from '../catalog';
import { renderSkinPreview } from './shop-announcement.renderer';

export function announcementView(items: ShopItem[], expiresAt: Date): MessageCreateOptions {
  const files: AttachmentBuilder[] = [];
  const embeds: EmbedBuilder[] = [];
  const title = items.length === 1 ? 'Nouveauté' : 'Nouveautés';
  const lines = items.map(item => {
    const skin = SKINS.find(s => s.id === item.ascensionSkin);
    if (skin) {
      const name = `skin-${skin.id}.png`;
      files.push(new AttachmentBuilder(renderSkinPreview(skin, item.price), { name }));
      embeds.push(new EmbedBuilder().setImage(`attachment://${name}`));
    }
    const duration = item.durationDays ? ` · ${item.durationDays} jours` : item.ascensionSkin || item.cardTheme ? ' · à vie' : '';
    return `**${item.label}** · ${item.price} ${rc()}${duration}\n${item.description}`;
  });
  const content = `## 🛒 ${title} en boutique\n${lines.join('\n\n')}\n-# Disparaît <t:${Math.floor(expiresAt.getTime() / 1000)}:R>`;
  const components = [new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(activityLaunchButtonId('shop')).setLabel('Ouvrir la boutique').setStyle(ButtonStyle.Primary),
  )];
  return { content, embeds, components, files, allowedMentions: { parse: [] } };
}
