import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SeparatorBuilder, TextDisplayBuilder } from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { getBranding } from '../../../shared/config/branding';
import { rc } from '../../../shared/economy/currency';
import { peakHuntersGateway } from '../../../shared/peak-hunters';
import type { ChristmasGiftClaim, ChristmasGiftPackTier, ChristmasGiftRewards, ChristmasWindow } from '../christmas-gift.types';
import { CHRISTMAS_GIFT_OPEN_BUTTON_ID } from '../christmas-gift-ids';
import { CHRISTMAS_GIFT_TABLE, christmasGiftTier } from './christmas-gift.rewards';
import { unixSeconds } from './christmas-window';

const CHRISTMAS_RED = 0xc0392b;
const PACK_TIERS: ChristmasGiftPackTier[] = ['falaise', 'sommet'];

export interface ChristmasGiftMessageData {
  window: ChristmasWindow;
  openings: number;
}

const text = (content: string) => new TextDisplayBuilder().setContent(content);
const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;

function packLine(rewards: ChristmasGiftRewards, kind: 'packs' | 'tickets'): string | null {
  const parts = PACK_TIERS.filter(tier => rewards[kind][tier] > 0).map(tier => {
    const { label, emoji } = peakHuntersGateway.tierMeta(tier);
    const count = rewards[kind][tier];
    return kind === 'packs' ? `${emoji} **${plural(count, 'pack')} ${label}**` : `**${plural(count, 'expédition')} ${label}** ${emoji}`;
  });
  if (!parts.length) return null;
  return kind === 'packs' ? parts.join(' · ') : `🎟️ ${parts.join(' · ')}`;
}

export function christmasGiftLootLines(rewards: ChristmasGiftRewards): string[] {
  const lines = [
    rewards.money > 0 ? `${rc()} **+${rewards.money}** ${getBranding().currencyName}` : null,
    packLine(rewards, 'packs'),
    packLine(rewards, 'tickets'),
  ];
  return lines.filter((line): line is string => line !== null);
}

function tierTitle(claim: ChristmasGiftClaim): string {
  const { emoji, label } = christmasGiftTier(claim.tier);
  return `${emoji} ${label}`;
}

function openButton(window: ChristmasWindow): ButtonBuilder {
  const button = new ButtonBuilder().setCustomId(CHRISTMAS_GIFT_OPEN_BUTTON_ID).setEmoji('🎁');
  if (window.phase === 'open') return button.setLabel('Ouvrir mon cadeau').setStyle(ButtonStyle.Success);
  if (window.phase === 'before') return button.setLabel('Ouvrir mon cadeau').setStyle(ButtonStyle.Secondary);
  return button.setLabel('Distribution terminée').setStyle(ButtonStyle.Secondary);
}

function messageHeadline({ window, openings }: ChristmasGiftMessageData): string {
  const { refugeDefaultName } = getBranding();
  if (window.phase === 'before') {
    return [
      `# 🎄 Le cadeau de Noël du ${refugeDefaultName}`,
      `Un cadeau t’attend sous le sapin… Il s’ouvrira le **25 décembre à minuit**, <t:${unixSeconds(window.opensAt)}:R>.`,
    ].join('\n');
  }
  if (window.phase === 'open') {
    return [
      '# 🎄 Joyeux Noël !',
      `Le Père Noël est passé au ${refugeDefaultName} : ton cadeau t’attend. Ouvre-le avant minuit, <t:${unixSeconds(window.closesAt)}:R>.`,
    ].join('\n');
  }
  return [
    '# 🎄 Noël est passé',
    `La distribution est terminée : **${plural(openings, 'cadeau')}** ${openings > 1 ? 'ouverts' : 'ouvert'} cette année. Merci à toutes et à tous, et à l’année prochaine !`,
  ].join('\n');
}

export function christmasGiftMessage(data: ChristmasGiftMessageData): ContainerBuilder {
  const container = new ContainerBuilder().setAccentColor(CHRISTMAS_RED).addTextDisplayComponents(text(messageHeadline(data)));
  if (data.window.phase !== 'ended') {
    container.addSeparatorComponents(new SeparatorBuilder().setDivider(true)).addTextDisplayComponents(
      text(
        [
          '### 🎁 Sous le sapin',
          CHRISTMAS_GIFT_TABLE.map(tier => `${tier.emoji} **${tier.label}**`).join(' · '),
          `-# ${getBranding().currencyName}, packs Peak Hunters et expéditions Falaise et Sommet : même le plus petit cadeau est généreux.`,
          '-# Un cadeau par membre, à ouvrir le 25 décembre seulement.',
        ].join('\n'),
      ),
    );
  }
  return container.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(openButton(data.window)));
}

function festiveNote(content: string): ContainerBuilder {
  return new ContainerBuilder().setAccentColor(CHRISTMAS_RED).addTextDisplayComponents(text(content));
}

export function christmasGiftTooEarly(window: ChristmasWindow): ContainerBuilder {
  return festiveNote(`🎄 **Patience !** Le cadeau s’ouvre le 25 décembre à minuit <t:${unixSeconds(window.opensAt)}:R> 🎄`);
}

export function christmasGiftEnded(claim: ChristmasGiftClaim | null): ContainerBuilder {
  const lines = ['🎄 **La distribution de Noël est terminée.** Rendez-vous l’année prochaine sous le sapin !'];
  if (claim) lines.push('', `-# Ton cadeau cette année : **${tierTitle(claim)}**`, ...christmasGiftLootLines(claim.rewards));
  return festiveNote(lines.join('\n'));
}

export function christmasGiftAlreadyOpened(claim: ChristmasGiftClaim): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(christmasGiftTier(claim.tier).accentColor)
    .addTextDisplayComponents(
      text(
        [
          '🎁 **Tu as déjà ouvert ton cadeau cette année !**',
          `Tu avais tiré le palier **${tierTitle(claim)}** :`,
          ...christmasGiftLootLines(claim.rewards),
        ].join('\n'),
      ),
    );
}

export function christmasGiftOpened(claim: ChristmasGiftClaim): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(christmasGiftTier(claim.tier).accentColor)
    .addTextDisplayComponents(text(`# ${tierTitle(claim)} !\nJoyeux Noël <@${claim.userId}> ! Voici ce que contenait ton cadeau :`))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(
      text([...christmasGiftLootLines(claim.rewards), '', '-# Tout est déjà rangé : packs dans ton inventaire, expéditions prêtes à partir dans Peak Hunters.'].join('\n')),
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(activityLaunchButtonId('packs')).setLabel('Ouvrir mes packs').setEmoji('🎴').setStyle(ButtonStyle.Primary),
      ),
    );
}

export function christmasGiftAnnouncement(claim: ChristmasGiftClaim, refugeChannelId: string | null): ContainerBuilder {
  const invitation = refugeChannelId ? `Ton cadeau t’attend aussi dans <#${refugeChannelId}>, jusqu’à minuit.` : 'Ton cadeau t’attend aussi, jusqu’à minuit.';
  return new ContainerBuilder()
    .setAccentColor(christmasGiftTier(claim.tier).accentColor)
    .addTextDisplayComponents(text(`## 🎄 ${tierTitle(claim)} pour <@${claim.userId}> !\n<@${claim.userId}> vient d’ouvrir son cadeau de Noël :`))
    .addTextDisplayComponents(text([...christmasGiftLootLines(claim.rewards), '', `-# Et toi, qu’y a-t-il sous ton sapin ? ${invitation}`].join('\n')));
}

export function christmasGiftFailure(): ContainerBuilder {
  return festiveNote('🎄 Le traîneau a eu un petit raté : ton cadeau n’a pas pu être livré entièrement. Réessaie dans un instant : ce qui est déjà livré ne sera pas donné deux fois.');
}
