import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  TextDisplayBuilder,
  type Client,
} from 'discord.js';
import { refugeActionButtonId } from '../../../shared/refuge/refuge-action-buttons';
import type { HighlightAnnouncement, HighlightPublisher } from '../highlights.types';

export class UnsupportedHighlightChannelError extends Error {
  constructor(channelId: string) {
    super(`le salon ${channelId} n'accepte pas de messages (salon textuel ou fil attendu)`);
  }
}

export function highlightContainer(announcement: HighlightAnnouncement): ContainerBuilder {
  const container = new ContainerBuilder()
    .setAccentColor(announcement.accentColor)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(announcement.lines.join('\n')));
  if (announcement.buttons.length) {
    container.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        announcement.buttons.map(button =>
          new ButtonBuilder()
            .setCustomId(refugeActionButtonId(button.action))
            .setLabel(button.label)
            .setEmoji(button.emoji)
            .setStyle(ButtonStyle.Secondary),
        ),
      ),
    );
  }
  return container;
}

export function discordHighlightPublisher(client: Client): HighlightPublisher {
  return {
    async publish(announcement) {
      const channel = await client.channels.fetch(announcement.channelId);
      if (!channel || channel.isDMBased()) throw new UnsupportedHighlightChannelError(announcement.channelId);
      if (channel.isThread() && channel.archived) await channel.setArchived(false);
      if (!channel.isSendable()) throw new UnsupportedHighlightChannelError(announcement.channelId);
      await channel.send({
        components: [highlightContainer(announcement)],
        flags: MessageFlags.IsComponentsV2,
        allowedMentions: { parse: [] },
      });
    },
  };
}
