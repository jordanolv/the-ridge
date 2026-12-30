import type { MessageReplyOptions } from 'discord.js';
import type { DeletableMessage } from '../../../../shared/discord/game-message-cleaner';
import { AVALANCHE_NUMBER_MAX, AVALANCHE_NUMBER_MIN } from '../constants/avalanche.constants';
import type { AvalanchePlayer } from './avalanche-panel';

export type NumberClaim = { status: 'claimed'; previous: number | null } | { status: 'taken' } | { status: 'closed' };

export type RegistrationOutcome = 'ignored' | 'closed' | 'taken' | 'shown' | 'kept';

export interface AvalancheEntryMessage extends DeletableMessage {
  authorId: string;
  content: string;
  react(emoji: string): Promise<unknown>;
  reply(options: MessageReplyOptions): Promise<unknown>;
}

export interface AvalancheRegistrationDeps {
  claim(userId: string, num: number): Promise<NumberClaim>;
  recordFirstEntry(userId: string): Promise<unknown>;
  showPlayers(): Promise<AvalanchePlayer[] | null>;
  removeEntry(message: DeletableMessage): Promise<boolean>;
}

export function parseAvalancheNumber(content: string): number | null {
  const num = Number(content.trim());
  return Number.isInteger(num) && num >= AVALANCHE_NUMBER_MIN && num <= AVALANCHE_NUMBER_MAX ? num : null;
}

export async function registerAvalancheEntry(message: AvalancheEntryMessage, deps: AvalancheRegistrationDeps): Promise<RegistrationOutcome> {
  const num = parseAvalancheNumber(message.content);
  if (num === null) return 'ignored';

  const claim = await deps.claim(message.authorId, num);
  if (claim.status === 'closed') return 'closed';
  if (claim.status === 'taken') {
    await message.react('❌').catch(() => {});
    await message
      .reply({ content: `❌ La position **${num}** est déjà prise, choisis-en une autre !`, allowedMentions: { parse: [], repliedUser: false } })
      .catch(() => {});
    return 'taken';
  }

  const isUpdate = claim.previous !== null;
  if (!isUpdate) await deps.recordFirstEntry(message.authorId);

  const shown = await deps.showPlayers();
  const displayed = shown?.some((p) => p.userId === message.authorId) ?? false;
  if (displayed && (await deps.removeEntry(message))) return 'shown';

  await message.react(isUpdate ? '🔁' : '✅').catch(() => {});
  return 'kept';
}
