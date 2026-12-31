import type { BotClient } from '../../../bot/client';
import { getGuildId } from '../../../shared/guild';
import {
  applyMemberColorRole,
  canManageMemberColorRole,
  claimMemberDaily,
  defaultTheme,
  findActiveMemberRental,
  listThemes,
  readMemberBalance,
  readMemberCardTheme,
  readMemberOwnedCardThemes,
  readMemberDailyStatus,
  readMemberRentals,
  readMemberStock,
  renderMemberThemePreview,
  replaceMemberCardThemeIf,
  revokeMemberColorRole,
  supportsGradient,
  updateMemberRentalVariant,
  writeMemberCardTheme,
} from '../../../shared/inventory/member-inventory';
import { publishActivityDailyEcho } from '../../../shared/refuge/activity-daily-echo';
import { ActivityInventoryLayoutRepository } from '../repositories/activity-inventory-layout.repository';
import type { ActivityInventoryDeps } from './activity-inventory';

export function inventoryDeps(client: BotClient): ActivityInventoryDeps {
  const guild = () => client.guilds.cache.get(getGuildId()) ?? null;
  const fetchMember = async (userId: string) => {
    const target = guild();
    if (!target) return null;
    return target.members.fetch(userId).catch(() => null);
  };

  return {
    now: () => new Date(),
    async isMember(userId) {
      return (await fetchMember(userId)) !== null;
    },
    supportsGradient() {
      const target = guild();
      return target ? supportsGradient(target) : false;
    },
    async canManageColorRole(userId) {
      const target = guild();
      if (!target) return false;
      return canManageMemberColorRole(target, userId);
    },
    readDailyStatus: (userId, now) => readMemberDailyStatus(userId, now),
    claimDaily: (userId, displayName) => claimMemberDaily(userId, displayName),
    publishDailyEcho: (userId, execution) => publishActivityDailyEcho(getGuildId(), userId, execution),
    readStock: userId => readMemberStock(userId),
    readRentals: (userId, now) => readMemberRentals(userId, now),
    findActiveRental: (userId, itemId, now) => findActiveMemberRental(userId, itemId, now),
    updateRentalVariant: (userId, itemId, variantId, now) => updateMemberRentalVariant(userId, itemId, variantId, now),
    readBalance: userId => readMemberBalance(userId),
    readCardTheme: userId => readMemberCardTheme(userId),
    readOwnedCardThemes: userId => readMemberOwnedCardThemes(userId),
    writeCardTheme: (userId, themeId) => writeMemberCardTheme(userId, themeId),
    replaceCardThemeIf: (userId, expectedThemeId, nextThemeId) => replaceMemberCardThemeIf(userId, expectedThemeId, nextThemeId),
    listThemes,
    defaultThemeId: () => defaultTheme().id,
    async renderThemePreview(activityUser, theme) {
      const [discordUser, member] = await Promise.all([
        client.users.fetch(activityUser.id).catch(() => null),
        fetchMember(activityUser.id),
      ]);
      return renderMemberThemePreview(activityUser.id, activityUser.displayName, theme, { user: discordUser, member });
    },
    async applyColorRole(userId, variant) {
      const member = await fetchMember(userId);
      if (!member) throw new Error('Membre introuvable sur le serveur');
      await applyMemberColorRole(member, variant);
    },
    async revokeColorRole(userId) {
      const target = guild();
      if (!target) return;
      const member = await fetchMember(userId);
      await revokeMemberColorRole(target, userId, member);
    },
    readBagLayout: userId => ActivityInventoryLayoutRepository.read(userId),
    writeBagLayout: (userId, slots) => ActivityInventoryLayoutRepository.write(userId, slots),
  };
}
