import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, SeparatorSpacingSize } from 'discord.js';
import { notificationToggleId } from '../games-hub-ids';
import { NOTIF_GAME_LABELS, type NotifGame } from '../games-hub.types';

const ACCENT_COLOR = 0xf4a261;

export type NotificationState = 'on' | 'off' | 'unavailable';

export interface NotificationLine {
  game: NotifGame;
  state: NotificationState;
}

const STATE_LABELS: Record<NotificationState, string> = {
  on: '🔔 Tu es pingé',
  off: '🔕 Pas de ping',
  unavailable: '⚠️ Rôle non configuré sur le serveur',
};

function toggleRow(line: NotificationLine): ActionRowBuilder<ButtonBuilder> {
  const disabled = line.state === 'unavailable';
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(notificationToggleId({ game: line.game, enabled: true }))
      .setLabel('Oui')
      .setStyle(line.state === 'on' ? ButtonStyle.Success : ButtonStyle.Secondary)
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId(notificationToggleId({ game: line.game, enabled: false }))
      .setLabel('Non')
      .setStyle(line.state === 'off' ? ButtonStyle.Danger : ButtonStyle.Secondary)
      .setDisabled(disabled),
  );
}

export function notificationsReply(lines: NotificationLine[], notice: string | null = null): ContainerBuilder {
  const container = new ContainerBuilder()
    .setAccentColor(ACCENT_COLOR)
    .addTextDisplayComponents(text =>
      text.setContent('## 🔔 Notifications des jeux\n-# Choisis les jeux pour lesquels tu veux être pingé au lancement.'),
    );
  for (const line of lines) {
    container
      .addSeparatorComponents(separator => separator.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
      .addTextDisplayComponents(text => text.setContent(`**${NOTIF_GAME_LABELS[line.game]}** · ${STATE_LABELS[line.state]}`))
      .addActionRowComponents(toggleRow(line));
  }
  if (notice) {
    container
      .addSeparatorComponents(separator => separator.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
      .addTextDisplayComponents(text => text.setContent(`-# ${notice}`));
  }
  return container;
}
