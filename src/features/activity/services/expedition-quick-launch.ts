import { MessageFlags, type InteractionEditReplyOptions, type InteractionReplyOptions } from 'discord.js';
import type { ExpeditionTierName, LaunchExpeditionResult } from '../activity.types';
import type { DrawnExpedition } from './activity-expeditions.service';
import type { ExpeditionPublicationOutcome } from './expedition-publication.service';
import type { LaunchedExpedition } from './expedition-publication.view';

const QUICK_LAUNCH_PREFIX = 'activity:expedition:';
const TIERS: readonly ExpeditionTierName[] = ['sentier', 'falaise', 'sommet'];

export const expeditionQuickLaunchId = (tier: ExpeditionTierName) => `${QUICK_LAUNCH_PREFIX}${tier}`;

export const isExpeditionQuickLaunchId = (customId: string) => customId.startsWith(QUICK_LAUNCH_PREFIX);

export function parseExpeditionQuickLaunchId(customId: string): ExpeditionTierName | null {
  if (!isExpeditionQuickLaunchId(customId)) return null;
  const tier = customId.slice(QUICK_LAUNCH_PREFIX.length);
  return (TIERS as readonly string[]).includes(tier) ? (tier as ExpeditionTierName) : null;
}

export interface ExpeditionQuickLaunchInteraction {
  id: string;
  customId: string;
  channelId: string | null;
  user: { id: string };
  reply(options: InteractionReplyOptions): Promise<unknown>;
  deferReply(options: { flags: number }): Promise<unknown>;
  editReply(options: InteractionEditReplyOptions): Promise<unknown>;
  deleteReply(): Promise<unknown>;
}

export interface ExpeditionQuickLaunchDeps {
  draw(userId: string, tier: ExpeditionTierName, requestId: string): Promise<DrawnExpedition>;
  publish(expedition: LaunchedExpedition): Promise<ExpeditionPublicationOutcome>;
  tierLabel(tier: ExpeditionTierName): string;
}

export const QUICK_LAUNCH_MESSAGES = {
  outdated: 'Ce bouton n’est plus à jour. Ouvre le camp de base pour lancer une expédition.',
  busy: 'Ton expédition précédente est encore en route : attends son retour avant d’en relancer une.',
  noTicket: (label: string) => `Tu n’as plus de ticket ${label}. Passe en vocal ou ouvre des packs pour en gagner.`,
  failed: 'Le tirage de l’expédition a échoué. Réessaie dans un instant.',
  publishedHere: '-# 📣 Publiée dans ce salon.',
};

type DrawnSuccess = Extract<LaunchExpeditionResult, { ok: true }>;

function privateSummary({ card, tierLabel, tickets, tier }: DrawnSuccess, publishedIn: string | null): string {
  const outcome = card.isDuplicate ? `🔁 Doublon : **${card.label}** · +${card.fragmentsGained} 🧩` : `✨ Nouvelle montagne : **${card.label}**`;
  const where = publishedIn ? `\n-# 📣 Publiée dans <#${publishedIn}>.` : '';
  return `🧭 Expédition ${tierLabel} · ${outcome}\n-# Tickets ${tierLabel} restants : ${tickets[tier]}${where}`;
}

/** Discord n'a pas de verrou par membre : un double clic arrive en deux interactions, la seconde est refusée tant que la première tire. */
export class ExpeditionQuickLaunch {
  private readonly inFlight = new Set<string>();

  constructor(private readonly deps: ExpeditionQuickLaunchDeps) {}

  async handle(interaction: ExpeditionQuickLaunchInteraction): Promise<void> {
    const tier = parseExpeditionQuickLaunchId(interaction.customId);
    const userId = interaction.user.id;
    if (!tier) return this.replyPrivately(interaction, QUICK_LAUNCH_MESSAGES.outdated);
    if (this.inFlight.has(userId)) return this.replyPrivately(interaction, QUICK_LAUNCH_MESSAGES.busy);

    this.inFlight.add(userId);
    try {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      await this.launch(interaction, userId, tier).catch(async error => {
        console.error('[Activity] expédition lancée depuis Discord :', error);
        await interaction.editReply({ content: QUICK_LAUNCH_MESSAGES.failed }).catch(() => undefined);
      });
    } finally {
      this.inFlight.delete(userId);
    }
  }

  private async launch(interaction: ExpeditionQuickLaunchInteraction, userId: string, tier: ExpeditionTierName): Promise<void> {
    const { result, expedition } = await this.deps.draw(userId, tier, `discord-${interaction.id}`);
    if ('reason' in result) {
      const content = result.reason === 'no-ticket' ? QUICK_LAUNCH_MESSAGES.noTicket(this.deps.tierLabel(tier)) : QUICK_LAUNCH_MESSAGES.failed;
      await interaction.editReply({ content });
      return;
    }

    const outcome = expedition ? await this.deps.publish(expedition) : null;
    const publishedIn = outcome?.status === 'published' ? outcome.channelId : null;
    if (publishedIn && publishedIn === interaction.channelId) {
      await interaction.deleteReply().catch(() => interaction.editReply({ content: QUICK_LAUNCH_MESSAGES.publishedHere }));
      return;
    }
    await interaction.editReply({ content: privateSummary(result, publishedIn), allowedMentions: { parse: [] } });
  }

  private async replyPrivately(interaction: ExpeditionQuickLaunchInteraction, content: string): Promise<void> {
    await interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => undefined);
  }
}
