import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder } from 'discord.js';
import { HOME_VIEW_ID, launchButtonId, publicViews, type ActivityViewDefinition } from '../activity-views';

const BUTTONS_PER_ROW = 5;

export const PANEL_INTRO = [
  '### 🏕️ Camp de base',
  'Ouvre l’Activity The Ridge directement sur la page de ton choix. Chaque bouton n’ouvre que ta propre vue.',
].join('\n');

function viewButton(view: ActivityViewDefinition): ButtonBuilder {
  return new ButtonBuilder()
    .setCustomId(launchButtonId({ view: view.id, params: {} }))
    .setLabel(view.label)
    .setEmoji(view.emoji)
    .setStyle(view.id === HOME_VIEW_ID ? ButtonStyle.Primary : ButtonStyle.Secondary);
}

export function activityPanel(views: readonly ActivityViewDefinition[]): ContainerBuilder {
  const buttons = publicViews(views);
  const container = new ContainerBuilder().addTextDisplayComponents(text => text.setContent(PANEL_INTRO));
  for (let start = 0; start < buttons.length; start += BUTTONS_PER_ROW) {
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(buttons.slice(start, start + BUTTONS_PER_ROW).map(viewButton));
    container.addActionRowComponents(row);
  }
  return container;
}
