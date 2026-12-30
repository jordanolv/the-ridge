import { ButtonInteraction, MessageFlags } from 'discord.js';
import { RL_SHOP_BUTTON_PREFIX, RL_TOURNAMENT_BUTTON_PREFIX } from '../rocket-league.constants';
import { RegistrationAction } from './rl-tournament.service';
import { tournamentComponents } from './rl-views';
import { parseShopButtonId, shopMessage } from './rl-shop.views';
import { reopenArchivedThread } from './rl-channels';
import { shopThumbnail } from './rl-shop.logo';
import { RlServices } from './rl.services';
import { describeError } from '../../../shared/utils/describe-error';
import { isSilentDiscordError } from '../../../shared/utils/discord-errors';
import { withRefugeContextualButtons } from '../../../shared/refuge/refuge-contextual-buttons';

type RlButtonServices = Pick<RlServices, 'tournaments' | 'shop' | 'log'>;
type RlButtonHandler = (interaction: ButtonInteraction, services: RlButtonServices) => Promise<void>;

const CLOSED_REASONS = {
  unknown: 'Ce tournoi n\'est plus suivi.',
  closed: 'Ce tournoi a déjà commencé.',
  'second-chance-closed': 'La seconde chance a déjà commencé.',
  'no-second-chance': 'Ce tournoi n\'a pas de seconde chance.',
} as const;

const ACTIONS: RegistrationAction[] = ['join', 'second', 'leave'];

export async function handleTournamentButton(interaction: ButtonInteraction, services: RlButtonServices): Promise<void> {
  const [action, tournamentId] = interaction.customId.slice(RL_TOURNAMENT_BUTTON_PREFIX.length + 1).split(':');
  if (!ACTIONS.includes(action as RegistrationAction) || !tournamentId) return;

  await interaction.deferUpdate();
  const result = await services.tournaments.register(tournamentId, interaction.user.id, action as RegistrationAction);
  if ('reason' in result) {
    await interaction.followUp({ content: CLOSED_REASONS[result.reason], flags: MessageFlags.Ephemeral });
    return;
  }
  await reopenArchivedThread(interaction.channel);
  await interaction.editReply({
    components: tournamentComponents(result.tournament, { includeActivityButton: !interaction.channel?.isThread() }),
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] },
  });
}

export async function handleShopButton(interaction: ButtonInteraction, services: RlButtonServices): Promise<void> {
  const target = parseShopButtonId(interaction.customId);
  if (!target) return;
  await interaction.deferUpdate();
  const view = await services.shop.view(target.snapshotId, target.sectionIndex, interaction.message?.interactionMetadata?.user.id);
  if (!view) {
    await interaction.followUp({ content: 'Cette boutique n\'est plus disponible.', flags: MessageFlags.Ephemeral });
    return;
  }
  await reopenArchivedThread(interaction.channel);
  const inThread = interaction.channel?.isThread() ?? false;
  const message = shopMessage(view, shopThumbnail(interaction.client), { includeActivityButton: !inThread });
  await interaction.editReply({
    content: null,
    ...message,
    components: await withRefugeContextualButtons(message.components, 'rl-shop', { guildId: interaction.guildId, inThread }),
    attachments: [],
    allowedMentions: { parse: [] },
  });
}

const isButtonOf = (customId: string, prefix: string) => customId.startsWith(prefix + ':');

export function rlButtonHandler(customId: string): RlButtonHandler | null {
  if (isButtonOf(customId, RL_TOURNAMENT_BUTTON_PREFIX)) return handleTournamentButton;
  if (isButtonOf(customId, RL_SHOP_BUTTON_PREFIX)) return handleShopButton;
  return null;
}

const FAILURE_REPLY = { content: 'Une erreur est survenue, réessaie dans un instant.', flags: MessageFlags.Ephemeral } as const;

export async function runRlButton(interaction: ButtonInteraction, services: () => RlButtonServices): Promise<void> {
  const handler = rlButtonHandler(interaction.customId);
  if (!handler) return;
  const deps = services();
  try {
    await handler(interaction, deps);
  } catch (error) {
    const unreachable = isSilentDiscordError(error);
    const description = `${interaction.customId} (<@${interaction.user.id}>) : ${describeError(error)}`;
    console.error('[Rocket League] Bouton en échec :', description);
    deps.log(unreachable ? 'warning' : 'error', 'Bouton RL en échec', description);
    if (unreachable) return;
    await (interaction.replied || interaction.deferred ? interaction.followUp(FAILURE_REPLY) : interaction.reply(FAILURE_REPLY)).catch(() => {});
  }
}
