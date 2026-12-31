import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ContainerBuilder, MediaGalleryItemBuilder, SectionBuilder, ThumbnailBuilder } from 'discord.js';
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
export const BALANCE_ECHO_THUMBNAIL_NAME = 'solde-echo.jpg';

const SHOP_BUTTON = REFUGE_BUTTONS.find((button): button is Extract<RefugePanelButton, { kind: 'activity' }> => button.kind === 'activity' && button.key === 'shop')!;

const amount = (value: number) => Math.round(value).toLocaleString('fr-FR');

export type BalanceAudience = 'self' | 'public';

function dailyLine(daily: BalanceSnapshot['daily'], audience: BalanceAudience): string {
  if (daily.canClaim) {
    return audience === 'public'
      ? '🎁 Daily : **disponible**'
      : '🎁 Daily : **disponible**, récupère-le avec le bouton 🎁 Daily';
  }
  const next = daily.nextAvailableAt ? ` · prochain <t:${Math.floor(daily.nextAvailableAt / 1000)}:R>` : '';
  return `🎁 Daily : déjà récupéré aujourd’hui${next}`;
}

function progressLines(balance: BalanceSnapshot, audience: BalanceAudience): string[] {
  return [
    `⭐ Niveau **${balance.level}** · ${amount(balance.xp.current)} / ${amount(balance.xp.required)} XP`,
    dailyLine(balance.daily, audience),
    `🔥 Série : ${days(balance.streak)}`,
  ];
}

export function balanceText(balance: BalanceSnapshot, audience: BalanceAudience = 'self'): string {
  return [`💰 **${amount(balance.money)}** ${rc()}`, ...progressLines(balance, audience)].join('\n');
}

export const showsShopButton = (settings: RefugeSettings, requester: Pick<RefugeRequester, 'inThread'>) => settings.activityButtons.shop && !requester.inThread;

export function balanceCard(balance: BalanceSnapshot, banner: Buffer | null, shopButton: boolean, audience: BalanceAudience = 'self'): RefugeCard {
  const container = new ContainerBuilder().setAccentColor(REFUGE_ACCENT_COLOR);
  if (banner) {
    const labelPrefix = audience === 'public' ? 'Solde' : 'Mon solde';
    container.addMediaGalleryComponents(gallery =>
      gallery.addItems(new MediaGalleryItemBuilder().setURL(`attachment://${BALANCE_BANNER_NAME}`).setDescription(`${labelPrefix} : ${balanceLabel(balance.money)}`)),
    );
  }
  container.addTextDisplayComponents(text => text.setContent(banner ? progressLines(balance, audience).join('\n') : balanceText(balance, audience)));
  if (shopButton) container.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(panelButton(SHOP_BUTTON)));
  return {
    components: [container],
    componentsV2: true,
    files: banner ? [new AttachmentBuilder(banner, { name: BALANCE_BANNER_NAME })] : undefined,
  };
}

export function balanceEchoCard(balance: BalanceSnapshot, thumbnail: Buffer | null): RefugeCard {
  const summary = [
    `### **${amount(balance.money)}** ${rc()}`,
    `⭐ Niveau **${balance.level}** · ${amount(balance.xp.current)} / ${amount(balance.xp.required)} XP · 🔥 Série : ${days(balance.streak)}`,
    dailyLine(balance.daily, 'public'),
  ].join('\n');
  const container = new ContainerBuilder().setAccentColor(REFUGE_ACCENT_COLOR);
  if (thumbnail) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(text => text.setContent(summary))
        .setThumbnailAccessory(
          new ThumbnailBuilder()
            .setURL(`attachment://${BALANCE_ECHO_THUMBNAIL_NAME}`)
            .setDescription(`Solde : ${balanceLabel(balance.money)}`),
        ),
    );
  } else {
    container.addTextDisplayComponents(text => text.setContent(summary));
  }
  return {
    components: [container],
    componentsV2: true,
    files: thumbnail ? [new AttachmentBuilder(thumbnail, { name: BALANCE_ECHO_THUMBNAIL_NAME })] : undefined,
  };
}

export const balanceAction =
  (sources: Pick<RefugeActionSources, 'balance' | 'balanceBanner' | 'balanceThumbnail'>): RefugeAction =>
  async ({ requester, settings }) => {
    const balance = await sources.balance(requester.user.id);
    if (!balance) return { reply: textCard(NO_PROFILE_MESSAGE) };
    const [banner, thumbnail] = await Promise.all([
      sources.balanceBanner(balance.money),
      sources.balanceThumbnail(balance.money),
    ]);
    return {
      reply: balanceCard(balance, banner, showsShopButton(settings, requester), 'self'),
      echo: {
        target: 'activityChannelId',
        headline: `💰 <@${requester.user.id}> fait le point sur son solde`,
        card: balanceEchoCard(balance, thumbnail),
      },
    };
  };
