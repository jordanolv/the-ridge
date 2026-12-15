import { UserService } from '../../features/user/services/user.service';

/** Crée de la monnaie pour un joueur existant ; refuse un compte inconnu plutôt que d'écrire un log économie sans versement. */
export async function mintToPlayer(discordId: string, amount: number, reason: string): Promise<void> {
  if (!(await UserService.getUserByDiscordId(discordId))) throw new Error('compte joueur introuvable');
  await UserService.updateUserMoney(discordId, amount, reason, 'mint');
}
