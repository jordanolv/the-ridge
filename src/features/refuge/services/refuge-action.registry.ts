import { MessageFlags } from 'discord.js';
import { parseRefugeActionId } from '../refuge-action-id';
import type { RefugeActionKey, RefugeActionRule } from '../refuge.types';

export interface RefugeActionInteraction {
  customId: string;
  guildId: string | null;
  user: { id: string };
  replied: boolean;
  deferred: boolean;
  reply(options: { content: string; flags: number }): Promise<unknown>;
  followUp(options: { content: string; flags: number }): Promise<unknown>;
}

export interface RefugeActionContext {
  key: RefugeActionKey;
  guildId: string;
  userId: string;
  rule: RefugeActionRule;
}

export type RefugeActionHandler<I extends RefugeActionInteraction = RefugeActionInteraction> = (
  interaction: I,
  context: RefugeActionContext,
) => Promise<void>;

export interface RefugeActionRegistryDeps {
  rule: (guildId: string, key: RefugeActionKey) => Promise<RefugeActionRule>;
  onError: (error: unknown, context: RefugeActionContext) => Promise<void>;
}

export type DispatchOutcome = 'handled' | 'unavailable' | 'disabled' | 'unknown' | 'failed';

export const UNAVAILABLE_MESSAGE = '🛠️ Action bientôt disponible.';
export const DISABLED_MESSAGE = '🚫 Cette action est désactivée pour le moment.';
export const UNKNOWN_MESSAGE = '❓ Ce bouton n’est plus valide : le panneau du Refuge va être mis à jour.';
export const FAILED_MESSAGE = '⚠️ Oups, l’action n’a pas abouti. Réessaie dans un instant.';

export class RefugeActionRegistry<I extends RefugeActionInteraction = RefugeActionInteraction> {
  private readonly handlers = new Map<RefugeActionKey, RefugeActionHandler<I>>();

  register(key: RefugeActionKey, handler: RefugeActionHandler<I>): void {
    if (this.handlers.has(key)) throw new Error(`Action du Refuge déjà enregistrée : ${key}`);
    this.handlers.set(key, handler);
  }

  has(key: RefugeActionKey): boolean {
    return this.handlers.has(key);
  }

  registered(): RefugeActionKey[] {
    return [...this.handlers.keys()];
  }

  async dispatch(interaction: I, deps: RefugeActionRegistryDeps): Promise<DispatchOutcome> {
    const key = parseRefugeActionId(interaction.customId);
    if (!key || !interaction.guildId) return this.answer(interaction, UNKNOWN_MESSAGE, 'unknown');

    const handler = this.handlers.get(key);
    if (!handler) return this.answer(interaction, UNAVAILABLE_MESSAGE, 'unavailable');

    const context: RefugeActionContext = { key, guildId: interaction.guildId, userId: interaction.user.id, rule: await deps.rule(interaction.guildId, key) };
    if (!context.rule.enabled) return this.answer(interaction, DISABLED_MESSAGE, 'disabled');

    try {
      await handler(interaction, context);
      return 'handled';
    } catch (error) {
      await deps.onError(error, context).catch(() => undefined);
      return this.answer(interaction, FAILED_MESSAGE, 'failed');
    }
  }

  private async answer(interaction: I, content: string, outcome: DispatchOutcome): Promise<DispatchOutcome> {
    const message = { content, flags: MessageFlags.Ephemeral };
    if (interaction.replied || interaction.deferred) await interaction.followUp(message);
    else await interaction.reply(message);
    return outcome;
  }
}
