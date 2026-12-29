import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ContainerBuilder, MediaGalleryItemBuilder } from 'discord.js';
import { rc } from '../../../shared/economy/currency';
import { REFUGE_BUTTONS, type RefugePanelButton } from '../refuge-panel.catalog';
import type { RefugeSettings } from '../refuge.types';
import { balanceLabel } from '../services/balance-banner.layout';
import { textCard, type RefugeCard } from '../services/refuge-card';
import { panelButton, REFUGE_ACCENT_COLOR } from '../services/refuge-panel.view';
import type { BalanceSnapshot, RefugeActionSources, RefugeRequester } from './refuge-action.sources';
import type { RefugeAction } from './refuge-action.runner';
import { NO_PROFILE_MESSAGE } from './profile.action';
import { days } from './refuge-format';

export const BALANCE_BANNER_NAME = 'solde.jpg';

const SHOP_BUTTON = REFUGE_BUTTONS.find((button): button is Extract<RefugePanelButton, { kind: 'activity' }> => button.kind === 'activity' && button.key === 'shop')!;

const amount = (value: number) => Math.round(value).toLocaleString('fr-FR');

function dailyLine(daily: BalanceSnapshot['daily']): string {
  if (daily.canClaim) return '🎁 Daily : **disponible**, récupère-le avec le bouton 🎁 Daily';
  const next = daily.nextAvailableAt ? ` · prochain <t:${Math.floor(daily.nextAvailableAt / 1000)}:R>` : '';
  return `🎁 Daily : déjà récupéré aujourd’hui${next}`;
}

function progressLines(balance: BalanceSnapshot): string[] {
  return [
    `⭐ Niveau **${balance.level}** · ${amount(balance.xp.current)} / ${amount(balance.xp.required)} XP`,
    dailyLine(balance.daily),
    `🔥 Série : ${days(balance.streak)}`,
  ];
}

export function balanceText(balance: BalanceSnapshot): string {
  return [`💰 **${amount(balance.money)}** ${rc()}`, ...progressLines(balance)].join('\n');
}

/** La Boutique se lance dans l'Activity : jamais dans un fil, ni si le dashboard a retiré son bouton du panneau. */
export const showsShopButton = (settings: RefugeSettings, requester: Pick<RefugeRequester, 'inThread'>) => settings.activityButtons.shop && !requester.inThread;

export function balanceCard(balance: BalanceSnapshot, banner: Buffer | null, shopButton: boolean): RefugeCard {
  const container = new ContainerBuilder().setAccentColor(REFUGE_ACCENT_COLOR);
  if (banner) {
    container.addMediaGalleryComponents(gallery =>
      gallery.addItems(new MediaGalleryItemBuilder().setURL(`attachment://${BALANCE_BANNER_NAME}`).setDescription(`Mon solde : ${balanceLabel(balance.money)}`)),
    );
  }
  container.addTextDisplayComponents(text => text.setContent(banner ? progressLines(balance).join('\n') : balanceText(balance)));
  if (shopButton) container.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(panelButton(SHOP_BUTTON)));
  return {
    components: [container],
    componentsV2: true,
    files: banner ? [new AttachmentBuilder(banner, { name: BALANCE_BANNER_NAME })] : undefined,
  };
}

export const balanceAction =
  (sources: Pick<RefugeActionSources, 'balance' | 'balanceBanner'>): RefugeAction =>
  async ({ requester, settings }) => {
    const balance = await sources.balance(requester.user.id);
    if (!balance) return { reply: textCard(NO_PROFILE_MESSAGE) };
    const banner = await sources.balanceBanner(balance.money);
    return {
      reply: balanceCard(balance, banner, showsShopButton(settings, requester)),
      echo: {
        target: 'activityChannelId',
        headline: `💰 <@${requester.user.id}> fait le point sur son solde`,
        card: textCard(`**${amount(balance.money)}** ${rc()} · niveau **${balance.level}**`),
      },
    };
  };
