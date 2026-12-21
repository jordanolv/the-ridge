import { Events, MessageFlags, type ContainerBuilder, type Interaction } from 'discord.js';
import { LogService } from '../../../shared/logs/logs.service';
import { CHRISTMAS_GIFT_OPEN_BUTTON_ID } from '../christmas-gift-ids';
import type { ChristmasGiftOutcome } from '../services/christmas-gift-claim.service';
import { christmasGiftTier } from '../services/christmas-gift.rewards';
import { CHRISTMAS_GIFT_LOG, christmasGiftClaims } from '../services/christmas-gift.runtime';
import {
  christmasGiftAlreadyOpened,
  christmasGiftEnded,
  christmasGiftFailure,
  christmasGiftOpened,
  christmasGiftTooEarly,
} from '../services/christmas-gift.views';

function replyFor(outcome: ChristmasGiftOutcome): ContainerBuilder {
  switch (outcome.kind) {
    case 'too-early':
      return christmasGiftTooEarly(outcome.window);
    case 'ended':
      return christmasGiftEnded(outcome.claim);
    case 'already-opened':
      return christmasGiftAlreadyOpened(outcome.claim);
    case 'opened':
      return christmasGiftOpened(outcome.claim);
  }
}

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(_client: unknown, interaction: Interaction) {
    if (!interaction.isButton() || interaction.customId !== CHRISTMAS_GIFT_OPEN_BUTTON_ID || !interaction.guildId) return;
    try {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const outcome = await christmasGiftClaims(interaction.client).claim(interaction.guildId, {
        id: interaction.user.id,
        username: interaction.user.username,
      });
      await interaction.editReply({ components: [replyFor(outcome)], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
      if (outcome.kind === 'opened') {
        const { label } = christmasGiftTier(outcome.claim.tier);
        await LogService.info(`<@${interaction.user.id}> a ouvert son cadeau de Noël : **${label}**`, CHRISTMAS_GIFT_LOG).catch(() => {});
      }
    } catch (error) {
      await LogService.error(`Cadeau de Noël en échec pour <@${interaction.user.id}> : ${(error as Error).message}`, CHRISTMAS_GIFT_LOG).catch(() => {});
      const failure = { components: [christmasGiftFailure()], allowedMentions: { parse: [] } };
      if (interaction.deferred) await interaction.editReply({ ...failure, flags: MessageFlags.IsComponentsV2 }).catch(() => {});
      else await interaction.reply({ ...failure, flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral }).catch(() => {});
    }
  },
};
