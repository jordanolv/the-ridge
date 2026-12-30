import { ContainerBuilder } from 'discord.js';
import { activeRefugeSections, type RefugePanelSection } from '../refuge-panel.catalog';
import type { RefugeSettings } from '../refuge.types';
import { buttonRow, panelLayout, REFUGE_ACCENT_COLOR } from './refuge-panel.view';

export function universeCard(settings: RefugeSettings, universeId: string, catalog: readonly RefugePanelSection[] = activeRefugeSections()): ContainerBuilder | null {
  const universe = panelLayout(settings, catalog).universes.find(row => row.section.id === universeId);
  if (!universe) return null;
  const { section, buttons } = universe;
  const heading = [`### ${[section.emoji, section.label].filter(Boolean).join(' ')}`, section.blurb].filter(Boolean).join('\n');
  return new ContainerBuilder()
    .setAccentColor(REFUGE_ACCENT_COLOR)
    .addTextDisplayComponents(text => text.setContent(heading))
    .addActionRowComponents(buttonRow(buttons));
}
