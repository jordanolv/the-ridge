import { RlLinkRepository } from '../../features/rocket-league/repositories/rl-link.repository';
import { rlServices } from '../../features/rocket-league/services/rl.runtime';

export const rlMemberLink = {
  enabled: () => rlServices().enabled,
  epicName: async (discordId: string): Promise<string | null> => (await RlLinkRepository.findByDiscordId(discordId))?.epicName ?? null,
};
