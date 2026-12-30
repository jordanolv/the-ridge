import {
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
} from 'discord.js';
import commandsConfig from '../../../config/commands.json';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';

export const HELP_CATEGORY_SELECT_ID = 'help:category';
export const HELP_ACCENT = 0x4db2f0;

export interface HelpCommand {
  name: string;
  description: string;
  usage: string;
}

export interface HelpCategory {
  id: string;
  name: string;
  emoji: string;
  description: string;
  adminOnly?: boolean;
  commands: HelpCommand[];
}

export interface HelpContext {
  brandName: string;
  currencyName: string;
  rocketLeagueEnabled: boolean;
  isAdmin: boolean;
  guildId: string | null;
  refugeChannelId: string | null;
}

const CATEGORIES = commandsConfig.categories as HelpCategory[];

export function helpCategories({ currencyName, rocketLeagueEnabled, isAdmin }: Pick<HelpContext, 'currencyName' | 'rocketLeagueEnabled' | 'isAdmin'>): HelpCategory[] {
  return CATEGORIES.filter(category => isAdmin || !category.adminOnly).map(category => ({
    ...category,
    commands: category.commands
      .filter(command => rocketLeagueEnabled || command.name !== 'rl')
      .map(command => ({ ...command, description: command.description.replace(/RidgeCoins/g, currencyName) })),
  }));
}

const text = (content: string) => new TextDisplayBuilder().setContent(content);
const separator = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);

function intro({ brandName, refugeChannelId }: HelpContext): string {
  const refuge = refugeChannelId ? `<#${refugeChannelId}>` : 'le Refuge';
  return [
    '-# GUIDE',
    '## Tout passe par le Refuge',
    `Un clic dans ${refuge} : daily, profil, solde, rôles, Expédition. Le reste vit dans l’Activity ${brandName}.`,
  ].join('\n');
}

function shortcuts({ brandName, guildId, refugeChannelId }: HelpContext): ButtonBuilder[] {
  const open = new ButtonBuilder().setCustomId(activityLaunchButtonId('home')).setLabel(`Ouvrir ${brandName}`).setEmoji('🚀');
  if (!guildId || !refugeChannelId) return [open.setStyle(ButtonStyle.Primary)];
  const refuge = new ButtonBuilder()
    .setStyle(ButtonStyle.Link)
    .setURL(`https://discord.com/channels/${guildId}/${refugeChannelId}`)
    .setLabel('Aller au Refuge')
    .setEmoji('🧭');
  return [refuge, open.setStyle(ButtonStyle.Secondary)];
}

const commandChips = (category: HelpCategory) => category.commands.map(command => `\`/${command.name}\``).join(' ');

function overview(categories: readonly HelpCategory[]): string {
  return categories.map(category => `### ${category.emoji} ${category.name}\n${commandChips(category)}`).join('\n');
}

function detail(category: HelpCategory): string {
  const lines = category.commands.map(command => {
    const usage = command.usage.trim() ? ` \`/${command.name} ${command.usage.trim()}\`` : '';
    return `**/${command.name}** · ${command.description}${usage ? `\n-# ${usage.trim()}` : ''}`;
  });
  const reserved = category.adminOnly ? '\n-# ⚠️ Réservées aux administrateurs.' : '';
  return `### ${category.emoji} ${category.name}\n${category.description}${reserved}\n\n${lines.join('\n')}`;
}

function categoryMenu(categories: readonly HelpCategory[], selected: string | null): StringSelectMenuBuilder {
  return new StringSelectMenuBuilder()
    .setCustomId(HELP_CATEGORY_SELECT_ID)
    .setPlaceholder('Détail d’une catégorie…')
    .addOptions(
      { label: 'Vue d’ensemble', value: 'overview', emoji: '📖', default: selected === null },
      ...categories.map(category => ({
        label: category.name,
        description: category.description.slice(0, 100),
        emoji: category.emoji,
        value: category.id,
        default: category.id === selected,
      })),
    );
}

/** `selected` : l'id d'une catégorie à détailler ; inconnu ou absent, la vue d'ensemble. */
export function helpCard(context: HelpContext, selected: string | null = null): ContainerBuilder {
  const categories = helpCategories(context);
  const focused = categories.find(category => category.id === selected) ?? null;
  return new ContainerBuilder()
    .setAccentColor(HELP_ACCENT)
    .addTextDisplayComponents(text(intro(context)))
    .addActionRowComponents(row => row.addComponents(...shortcuts(context)))
    .addSeparatorComponents(separator())
    .addTextDisplayComponents(text(focused ? detail(focused) : overview(categories)))
    .addSeparatorComponents(separator())
    .addActionRowComponents(row => row.addComponents(categoryMenu(categories, focused?.id ?? null)));
}
