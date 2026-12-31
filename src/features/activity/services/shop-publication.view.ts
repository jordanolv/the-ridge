import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  TextDisplayBuilder,
  type MessageCreateOptions,
} from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { getBranding } from '../../../shared/config/branding';
import { rc } from '../../../shared/economy/currency';
import { formatHex, quantityLabel, type ShopItem, type ShopVariant } from '../../../shared/shop';

export const SHOP_ECHO_ACCENT = 0x2ecc71;

export interface PublishedShopPurchase {
  userId: string;
  requestId: string;
  item: ShopItem;
  variant?: ShopVariant;
  quantity: number;
  total: number;
  expiresAt?: Date;
}

export interface ShopEchoViewOptions {
  showButtons: boolean;
  showShopButton: boolean;
}

function itemSummary(item: ShopItem, variant: ShopVariant | undefined): string {
  if (!variant) return `${item.emoji} **${item.label}**`;
  if (!item.colorPicker) return `${item.emoji} **${item.label}** — **${variant.label}**`;
  const hex =
    variant.secondaryColor === undefined
      ? formatHex(variant.color)
      : `${formatHex(variant.color)} → ${formatHex(variant.secondaryColor)}`;
  return hex === variant.label
    ? `${item.emoji} **${item.label}** — **${hex}**`
    : `${item.emoji} **${item.label}** — **${variant.label}** (\`${hex}\`)`;
}

function purchaseMeta({ item, quantity, total, expiresAt }: PublishedShopPurchase): string {
  const parts = [`**${total.toLocaleString('fr-FR')}** ${rc()}`];
  if (item.cardTheme || item.ascensionSkin) {
    parts.push('débloqué à vie');
  } else if (item.durationDays) {
    parts.push(quantityLabel(item, quantity));
    if (expiresAt) parts.push(`jusqu’au <t:${Math.floor(expiresAt.getTime() / 1000)}:D>`);
  } else {
    parts.push(quantityLabel(item, quantity));
  }
  return `-# ${parts.join(' · ')}`;
}

function actionRow(showShopButton: boolean): ActionRowBuilder<ButtonBuilder> {
  const buttons: ButtonBuilder[] = [];
  if (showShopButton) {
    buttons.push(
      new ButtonBuilder()
        .setCustomId(activityLaunchButtonId('shop'))
        .setLabel('Boutique')
        .setEmoji('🛒')
        .setStyle(ButtonStyle.Secondary),
    );
  }
  buttons.push(
    new ButtonBuilder()
      .setCustomId(activityLaunchButtonId('home'))
      .setLabel(`Ouvrir ${getBranding().brandName}`)
      .setEmoji('🚀')
      .setStyle(ButtonStyle.Secondary),
  );
  return new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
}

export function shopPurchaseCard(purchase: PublishedShopPurchase, options: ShopEchoViewOptions): ContainerBuilder {
  const container = new ContainerBuilder()
    .setAccentColor(purchase.variant?.color ?? SHOP_ECHO_ACCENT)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          '## 🛒 Achat en boutique',
          `<@${purchase.userId}> vient d’acheter ${itemSummary(purchase.item, purchase.variant)} !`,
          purchaseMeta(purchase),
        ].join('\n'),
      ),
    );
  if (options.showButtons) container.addActionRowComponents(actionRow(options.showShopButton));
  return container;
}

export function shopPurchasePayload(purchase: PublishedShopPurchase, options: ShopEchoViewOptions): MessageCreateOptions {
  return {
    components: [shopPurchaseCard(purchase, options)],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  };
}
