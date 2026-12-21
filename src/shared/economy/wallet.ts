import { UserService } from '../../features/user/services/user.service';

/** Crée de la monnaie pour un joueur existant ; refuse un compte inconnu plutôt que d'écrire un log économie sans versement. */
export async function mintToPlayer(discordId: string, amount: number, reason: string): Promise<void> {
  if (!(await UserService.getUserByDiscordId(discordId))) throw new Error('compte joueur introuvable');
  await UserService.updateUserMoney(discordId, amount, reason, 'mint');
}

/** Crée le compte d'un membre qui n'a encore ni écrit ni parlé, pour qu'un versement ne soit pas refusé. */
export async function ensurePlayerAccount(member: { id: string; username: string }): Promise<void> {
  if (await UserService.getUserByDiscordId(member.id)) return;
  await UserService.createUser(member as Parameters<typeof UserService.createUser>[0]).catch(async error => {
    if (!(await UserService.getUserByDiscordId(member.id))) throw error;
  });
}
