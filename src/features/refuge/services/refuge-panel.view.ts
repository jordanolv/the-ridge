import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SeparatorSpacingSize } from 'discord.js';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { refugeActionButtonId } from '../refuge-action-id';
import { activeRefugeSections, type RefugePanelButton, type RefugePanelSection } from '../refuge-panel.catalog';
import { isRocketLeagueEnabled } from '../../../shared/config/features';
import type { RefugeActionKey, RefugeSettings } from '../refuge.types';

export const MAX_PANEL_ROWS = 5;
export const MAX_BUTTONS_PER_ROW = 5;

export interface RefugePanelRow {
  section: RefugePanelSection;
  buttons: RefugePanelButton[];
}

const RL_ACTIONS = new Set<RefugeActionKey>(['rl-rank', 'rl-leaderboard', 'rl-tournaments']);

export function isButtonEnabled(settings: RefugeSettings, button: RefugePanelButton): boolean {
  if (button.kind === 'action' && RL_ACTIONS.has(button.key) && !isRocketLeagueEnabled()) return false;
  return button.kind === 'action' ? settings.actions[button.key].enabled : settings.activityButtons[button.key];
}

export function panelRows(settings: RefugeSettings, catalog: readonly RefugePanelSection[] = activeRefugeSections()): RefugePanelRow[] {
  return settings.sections.flatMap(({ id, enabled }) => {
    const section = catalog.find(candidate => candidate.id === id);
    if (!enabled || !section) return [];
    const buttons = section.buttons.filter(button => isButtonEnabled(settings, button));
    return buttons.length ? [{ section, buttons }] : [];
  });
}

export function panelLayoutErrors(rows: readonly RefugePanelRow[]): string[] {
  const errors: string[] = [];
  if (!rows.length) errors.push('Le panneau doit garder au moins un bouton actif.');
  if (rows.length > MAX_PANEL_ROWS) errors.push(`Discord limite un message à ${MAX_PANEL_ROWS} lignes de boutons (${rows.length} demandées).`);
  for (const { section, buttons } of rows) {
    if (buttons.length > MAX_BUTTONS_PER_ROW) errors.push(`La section ${section.label} dépasse ${MAX_BUTTONS_PER_ROW} boutons (${buttons.length}).`);
  }
  return errors;
}

function buttonId(button: RefugePanelButton): string {
  return button.kind === 'action' ? refugeActionButtonId(button.key) : activityLaunchButtonId(button.view);
}

function panelButton(button: RefugePanelButton): ButtonBuilder {
  return new ButtonBuilder()
    .setCustomId(buttonId(button))
    .setLabel(button.label)
    .setEmoji(button.emoji)
    .setStyle(button.kind === 'activity' && button.key === 'home' ? ButtonStyle.Primary : ButtonStyle.Secondary);
}

export function refugePanel(settings: RefugeSettings, catalog: readonly RefugePanelSection[] = activeRefugeSections()): ContainerBuilder {
  const rows = panelRows(settings, catalog);
  const errors = panelLayoutErrors(rows);
  if (errors.length) throw new Error(errors.join(' '));

  const header = [`## ${settings.title}`, settings.description].filter(Boolean).join('\n');
  const container = new ContainerBuilder().addTextDisplayComponents(text => text.setContent(header));
  for (const { section, buttons } of rows) {
    container
      .addSeparatorComponents(separator => separator.setDivider(false).setSpacing(SeparatorSpacingSize.Small))
      .addTextDisplayComponents(text => text.setContent(`**${section.label}**`))
      .addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.map(panelButton)));
  }
  return container;
}
