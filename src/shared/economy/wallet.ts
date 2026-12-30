import { UserService } from '../../features/user/services/user.service';
import { LogService } from '../logs/logs.service';

/** Crée de la monnaie pour un joueur existant ; refuse un compte inconnu plutôt que d'écrire un log économie sans versement. */
export async function mintToPlayer(discordId: string, amount: number, reason: string): Promise<void> {
  if (!(await UserService.getUserByDiscordId(discordId))) throw new Error('compte joueur introuvable');
  await UserService.updateUserMoney(discordId, amount, reason, 'mint');
}

/**
 * Versement rejouable : le reçu est écrit avec le crédit, un rejeu ne verse rien de plus.
 * `LogService.record` avale ses erreurs : le journal (reçu en `ref`) est relu, et son absence fait
 * échouer l'appel pour que l'appelant rejoue jusqu'à ce que la page Économie voie l'émission.
 */
export async function mintOnce(discordId: string, amount: number, reason: string, receipt: string, feature?: string): Promise<void> {
  const credited = await UserService.creditOnce(discordId, amount, receipt);
  if (!credited && (await LogService.hasEconomyRef(discordId, receipt, 'mint'))) return;
  await LogService.economy(discordId, amount, reason, feature, 'mint', receipt);
  if (!(await LogService.hasEconomyRef(discordId, receipt, 'mint'))) throw new Error('journal économie du versement non écrit');
}

/** Crée le compte d'un membre qui n'a encore ni écrit ni parlé, pour qu'un versement ne soit pas refusé. */
export async function ensurePlayerAccount(member: { id: string; username: string }): Promise<void> {
  if (await UserService.getUserByDiscordId(member.id)) return;
  await UserService.createUser(member as Parameters<typeof UserService.createUser>[0]).catch(async error => {
    if (!(await UserService.getUserByDiscordId(member.id))) throw error;
  });
}

export type BurnOnceResult = 'debited' | 'funds';

export async function debitOnce(discordId: string, amount: number, receipt: string): Promise<BurnOnceResult> {
  return (await UserService.debitOnce(discordId, amount, receipt)) === 'funds' ? 'funds' : 'debited';
}

/** Débit d'une réservation que la reprise peut annuler : voir `UserService.debitUnlessVoided`. */
export function debitUnlessVoided(discordId: string, amount: number, receipt: string, voidReceipt: string): Promise<'debited' | 'voided' | 'funds'> {
  return UserService.debitUnlessVoided(discordId, amount, receipt, voidReceipt);
}

export function voidUnpaidDebit(discordId: string, receipt: string, voidReceipt: string): Promise<'paid' | 'voided'> {
  return UserService.voidDebit(discordId, receipt, voidReceipt);
}

export function playerBalance(discordId: string): Promise<number> {
  return UserService.getUserMoney(discordId);
}

export async function logBurnOnce(discordId: string, amount: number, reason: string, receipt: string, feature?: string): Promise<void> {
  if (await LogService.hasEconomyRef(discordId, receipt, 'burn')) return;
  await LogService.economy(discordId, -amount, reason, feature, 'burn', receipt);
  if (!(await LogService.hasEconomyRef(discordId, receipt, 'burn'))) throw new Error('journal économie du débit non écrit');
}
