import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryItemBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} from 'discord.js';
import { BANNER_DESCRIPTIONS } from '../../../shared/discord/banners';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { isRocketLeagueEnabled } from '../../../shared/config/features';
import { SKY } from '../../../shared/visual-identity/palette';
import { refugeActionButtonId } from '../refuge-action-id';
import { activeRefugeSections, type RefugePanelButton, type RefugePanelSection } from '../refuge-panel.catalog';
import type { RefugeScene } from '../refuge-scene.types';
import type { RefugeActionKey, RefugeSettings } from '../refuge.types';
import { REFUGE_UNIVERSE_MENU_ID } from '../refuge-universe-id';
import { topoText } from './refuge-topo.view';

export const MAX_PANEL_ROWS = 5;
export const MAX_BUTTONS_PER_ROW = 5;
export const MAX_UNIVERSES = 25;
export const UNIVERSE_MENU_PLACEHOLDER = 'Accéder à un univers…';

export const REFUGE_ACCENT_COLOR = Number.parseInt(SKY.slice(1), 16);

export interface RefugePanelRow {
  section: RefugePanelSection;
  buttons: RefugePanelButton[];
}

export interface RefugePanelLayout {
  rows: RefugePanelRow[];
  universes: RefugePanelRow[];
}

const RL_ACTIONS = new Set<RefugeActionKey>(['rl-rank', 'rl-leaderboard', 'rl-tournaments']);

export function isButtonEnabled(settings: RefugeSettings, button: RefugePanelButton): boolean {
  if (button.kind === 'action' && RL_ACTIONS.has(button.key) && !isRocketLeagueEnabled()) return false;
  return button.kind === 'action' ? settings.actions[button.key].enabled : settings.activityButtons[button.key];
}

function enabledSections(settings: RefugeSettings, catalog: readonly RefugePanelSection[]): RefugePanelRow[] {
  return settings.sections.flatMap(({ id, enabled }) => {
    const section = catalog.find(candidate => candidate.id === id);
    if (!enabled || !section) return [];
    const buttons = section.buttons.filter(button => isButtonEnabled(settings, button));
    return buttons.length ? [{ section, buttons }] : [];
  });
}

export function panelLayout(settings: RefugeSettings, catalog: readonly RefugePanelSection[] = activeRefugeSections()): RefugePanelLayout {
  const sections = enabledSections(settings, catalog);
  return {
    rows: [...sections.filter(row => row.section.placement === 'lead'), ...sections.filter(row => row.section.placement === 'row')],
    universes: sections.filter(row => row.section.placement === 'universe'),
  };
}

export function panelLayoutErrors({ rows, universes }: RefugePanelLayout): string[] {
  const errors: string[] = [];
  if (!rows.length && !universes.length) errors.push('Le panneau doit garder au moins un bouton actif.');
  const maxRows = MAX_PANEL_ROWS - (universes.length ? 1 : 0);
  if (rows.length > maxRows) errors.push(`Discord limite un message à ${MAX_PANEL_ROWS} lignes, menu des univers compris (${rows.length + (universes.length ? 1 : 0)} demandées).`);
  for (const { section, buttons } of [...rows, ...universes]) {
    if (buttons.length > MAX_BUTTONS_PER_ROW) errors.push(`La section ${section.label} dépasse ${MAX_BUTTONS_PER_ROW} boutons (${buttons.length}).`);
  }
  if (universes.length > MAX_UNIVERSES) errors.push(`Le menu des univers est limité à ${MAX_UNIVERSES} entrées (${universes.length}).`);
  return errors;
}

function buttonId(button: RefugePanelButton): string {
  return button.kind === 'action' ? refugeActionButtonId(button.key) : activityLaunchButtonId(button.view, button.params);
}

function buttonStyle(button: RefugePanelButton): ButtonStyle {
  if (button.kind === 'activity' && button.key === 'home') return ButtonStyle.Primary;
  if (button.kind === 'action' && button.key === 'daily') return ButtonStyle.Success;
  return ButtonStyle.Secondary;
}

export function panelButton(button: RefugePanelButton): ButtonBuilder {
  return new ButtonBuilder().setCustomId(buttonId(button)).setLabel(button.label).setEmoji(button.emoji).setStyle(buttonStyle(button));
}

export const buttonRow = (buttons: readonly RefugePanelButton[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.map(panelButton));

function universeMenu(universes: readonly RefugePanelRow[]): ActionRowBuilder<StringSelectMenuBuilder> {
  const options = universes.map(({ section }) => {
    const option = new StringSelectMenuOptionBuilder().setValue(section.id).setLabel(section.label);
    if (section.emoji) option.setEmoji(section.emoji);
    if (section.blurb) option.setDescription(section.blurb);
    return option;
  });
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder().setCustomId(REFUGE_UNIVERSE_MENU_ID).setPlaceholder(UNIVERSE_MENU_PLACEHOLDER).addOptions(options),
  );
}

const gap = (container: ContainerBuilder, divider = false) =>
  container.addSeparatorComponents(separator => separator.setDivider(divider).setSpacing(SeparatorSpacingSize.Small));

export function refugePanel(settings: RefugeSettings, catalog: readonly RefugePanelSection[] = activeRefugeSections(), scene: RefugeScene | null = null): ContainerBuilder {
  const layout = panelLayout(settings, catalog);
  const errors = panelLayoutErrors(layout);
  if (errors.length) throw new Error(errors.join(' '));

  const container = new ContainerBuilder().setAccentColor(REFUGE_ACCENT_COLOR);
  if (scene?.bannerName) {
    container.addMediaGalleryComponents(gallery =>
      gallery.addItems(new MediaGalleryItemBuilder().setURL(`attachment://${scene.bannerName}`).setDescription(BANNER_DESCRIPTIONS.refuge)),
    );
  }
  if (scene?.program) {
    const topo = topoText(scene.program, scene.now);
    container.addTextDisplayComponents(text => text.setContent(topo));
    gap(container, true);
  }
  for (const { buttons } of layout.rows) container.addActionRowComponents(buttonRow(buttons));
  if (layout.universes.length) container.addActionRowComponents(universeMenu(layout.universes));
  return container;
}
