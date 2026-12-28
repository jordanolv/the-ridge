import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} from 'discord.js';
import { REFUGE_ACCENT_COLOR } from '../services/refuge-panel.view';
import { rolesPageId, rolesPickId } from './refuge-roles-id';
import { clampPages, pageCount, pageFingerprint, pageOf } from './refuge-roles.rules';
import { SELF_ROLE_CATEGORIES, SELF_ROLE_CATEGORY_LABELS, type SelfRoleCatalog, type SelfRoleCategory, type SelfRolePages } from './refuge-roles.types';

export const ROLES_MENU_INTRO = '## 🎭 Mes rôles\n-# Coche ou décoche tes rôles dans chaque menu : seuls ceux du menu modifié changent, tes autres rôles restent intacts.';
export const NO_ROLE_AVAILABLE = '-# Aucun rôle disponible pour le moment.';

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;

function selectRow(catalog: SelfRoleCatalog, category: SelfRoleCategory, pages: SelfRolePages, has: (roleId: string) => boolean): ActionRowBuilder<StringSelectMenuBuilder> {
  const roles = pageOf(catalog.roles[category], pages[category]);
  const options = roles.map(role => {
    const option = new StringSelectMenuOptionBuilder().setLabel(role.label).setValue(role.roleId).setDefault(has(role.roleId));
    return role.emoji ? option.setEmoji(role.emoji) : option;
  });
  const { title } = SELF_ROLE_CATEGORY_LABELS[category];
  const select = new StringSelectMenuBuilder()
    .setCustomId(rolesPickId({ category, pages, fingerprint: pageFingerprint(roles) }))
    .setPlaceholder(`${title} : aucun rôle choisi`)
    .setMinValues(0)
    .setMaxValues(options.length)
    .addOptions(options);
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select);
}

function pagerRow(category: SelfRoleCategory, pages: SelfRolePages, total: number): ActionRowBuilder<ButtonBuilder> {
  const current = pages[category];
  const turn = (delta: -1 | 1, label: string, target: string) =>
    new ButtonBuilder()
      .setCustomId(rolesPageId({ ...pages, [category]: current + delta }, `${category}-${target}`))
      .setLabel(label)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(delta < 0 ? current === 0 : current >= total - 1);
  return new ActionRowBuilder<ButtonBuilder>().addComponents(turn(-1, '◀ Précédents', 'prev'), turn(1, 'Suivants ▶', 'next'));
}

export function rolesMenu(catalog: SelfRoleCatalog, requestedPages: SelfRolePages, has: (roleId: string) => boolean, notice: string | null = null): ContainerBuilder {
  const pages = clampPages(catalog, requestedPages);
  const container = new ContainerBuilder().setAccentColor(REFUGE_ACCENT_COLOR).addTextDisplayComponents(text => text.setContent(ROLES_MENU_INTRO));

  for (const category of SELF_ROLE_CATEGORIES) {
    const { emoji, title, hint } = SELF_ROLE_CATEGORY_LABELS[category];
    const roles = catalog.roles[category];
    const total = pageCount(roles);
    const heading = [`**${emoji} ${title}**`, total > 1 ? `· page ${pages[category] + 1} / ${total}` : null].filter(Boolean).join(' ');
    container
      .addSeparatorComponents(separator => separator.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
      .addTextDisplayComponents(text => text.setContent(`${heading}\n-# ${hint}`));
    if (!roles.length) {
      container.addTextDisplayComponents(text => text.setContent(NO_ROLE_AVAILABLE));
      continue;
    }
    container.addActionRowComponents(selectRow(catalog, category, pages, has));
    if (total > 1) container.addActionRowComponents(pagerRow(category, pages, total));
  }

  const footer = [
    catalog.unmanageable ? `⚠️ ${plural(catalog.unmanageable, 'rôle')} hors de portée du bot ne ${catalog.unmanageable > 1 ? 'sont' : 'est'} pas proposé${catalog.unmanageable > 1 ? 's' : ''} : préviens un admin.` : null,
    notice,
  ].filter((line): line is string => Boolean(line));
  if (footer.length) {
    container
      .addSeparatorComponents(separator => separator.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
      .addTextDisplayComponents(text => text.setContent(footer.join('\n')));
  }
  return container;
}
