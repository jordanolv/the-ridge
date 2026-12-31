import type { Guild, GuildMember, User } from 'discord.js';
import { FRAGMENTS_PER_EXPEDITION } from '../../features/peak-hunters/constants/peak-hunters.constants';
import { UserMountainsRepository } from '../../features/peak-hunters/repositories/user-mountains.repository';
import type { ExpeditionTier } from '../../features/peak-hunters/types/peak-hunters.types';
import {
  COLOR_PRESETS,
  colorVariantId,
  findItem,
  findVariant,
  formatHex,
  parseColorVariant,
  parseHex,
  type ShopVariant,
} from '../../features/shop/catalog';
import { ShopRentalRepository } from '../../features/shop/repositories/shop-rental.repository';
import { ColorRoleService, supportsGradient } from '../../features/shop/services/color-role.service';
import UserModel from '../../features/user/models/user.model';
import { UserService } from '../../features/user/services/user.service';
import {
  DailyService,
  claimDailyWith,
  computeDailyStatus,
  type DailyClaimDeps,
  type DailyClaimExecution,
  type DailyClaimOutcome,
  type DailyStatusSnapshot,
} from '../../features/user/services/daily.service';
import { defaultTheme, listThemes, type ProfileTheme } from '../../features/user/services/profile-card/engine/themes';
import { ProfileCardService } from '../../features/user/services/profile-card/profile-card.service';
import { profileTab, type ProfileData } from '../../features/user/services/profile-card/tabs/profile.tab';
import { SAMPLES } from '../../features/user/services/profile-card/tabs/samples';

export type { DailyClaimDeps, DailyClaimExecution, DailyClaimOutcome, DailyStatusSnapshot, ProfileTheme, ShopVariant };

export interface MemberPeakHuntersStock {
  packs: Record<ExpeditionTier, number>;
  expeditions: Record<ExpeditionTier, number>;
  fragments: number;
  fragmentsPerExpedition: number;
}

export interface MemberRentalSnapshot {
  itemId: string;
  variantId?: string;
  expiresAt: Date;
  label: string;
  emoji: string;
  variantLabel: string | null;
  swatch: string | null;
}

const TIERS: ExpeditionTier[] = ['sentier', 'falaise', 'sommet'];

export const COLOR_ROLE_ITEM_ID = 'role-color';
export const PROFILE_THEME_ITEM_ID = 'profile-theme';

export const colorRolePresets = () => COLOR_PRESETS.map(preset => ({ label: preset.label, hex: formatHex(preset.color) }));

export {
  claimDailyWith,
  colorVariantId,
  computeDailyStatus,
  defaultTheme,
  formatHex,
  listThemes,
  parseColorVariant,
  parseHex,
  supportsGradient,
};

export async function readMemberStock(userId: string): Promise<MemberPeakHuntersStock> {
  const doc = await UserMountainsRepository.getByUserId(userId);
  const packs = Object.fromEntries(TIERS.map(tier => [tier, doc ? UserMountainsRepository.packsOf(doc, tier) : 0])) as Record<ExpeditionTier, number>;
  const expeditions = Object.fromEntries(TIERS.map(tier => [tier, doc?.[`${tier}Tickets`] ?? 0])) as Record<ExpeditionTier, number>;
  return {
    packs,
    expeditions,
    fragments: doc?.fragments ?? 0,
    fragmentsPerExpedition: FRAGMENTS_PER_EXPEDITION,
  };
}

export async function readMemberRentals(userId: string, now = new Date()): Promise<MemberRentalSnapshot[]> {
  const rentals = await ShopRentalRepository.activeOf(userId, now);
  return rentals.flatMap(rental => {
    const item = findItem(rental.itemId);
    if (!item) return [];
    const variant = rental.variantId ? findVariant(item, rental.variantId) : undefined;
    const swatch = variant && item.colorPicker
      ? variant.secondaryColor === undefined
        ? formatHex(variant.color)
        : `linear-gradient(90deg, ${formatHex(variant.color)}, ${formatHex(variant.secondaryColor)})`
      : null;
    return [
      {
        itemId: rental.itemId,
        variantId: rental.variantId,
        expiresAt: rental.expiresAt,
        label: item.label,
        emoji: item.emoji,
        variantLabel: variant?.label ?? null,
        swatch,
      },
    ];
  });
}

export async function findActiveMemberRental(userId: string, itemId: string, now = new Date()): Promise<{ variantId?: string; expiresAt: Date } | null> {
  const rental = await ShopRentalRepository.findActive(userId, itemId, now);
  return rental ? { variantId: rental.variantId, expiresAt: rental.expiresAt } : null;
}

export function updateMemberRentalVariant(userId: string, itemId: string, variantId: string, now = new Date()): Promise<boolean> {
  return ShopRentalRepository.updateVariant(userId, itemId, variantId, now);
}

export async function readMemberBalance(userId: string): Promise<number> {
  const user = await UserModel.findOne({ discordId: userId }, { 'profil.money': 1 });
  return user?.profil?.money ?? 0;
}

export async function readMemberCardTheme(userId: string): Promise<{ hasAccount: boolean; cardTheme: string | null }> {
  const user = await UserModel.findOne({ discordId: userId }, { 'profil.cardTheme': 1 });
  if (!user) return { hasAccount: false, cardTheme: null };
  return { hasAccount: true, cardTheme: user.profil?.cardTheme ?? null };
}

export function readMemberOwnedCardThemes(userId: string): Promise<string[]> {
  return UserService.ownedCardThemes(userId);
}

export async function writeMemberCardTheme(userId: string, themeId: string | null): Promise<boolean> {
  const update = themeId ? { $set: { 'profil.cardTheme': themeId } } : { $unset: { 'profil.cardTheme': '' } };
  const result = await UserModel.updateOne({ discordId: userId }, update);
  return result.matchedCount > 0;
}

export async function replaceMemberCardThemeIf(
  userId: string,
  expectedThemeId: string,
  nextThemeId: string | null,
): Promise<void> {
  const update = nextThemeId ? { $set: { 'profil.cardTheme': nextThemeId } } : { $unset: { 'profil.cardTheme': '' } };
  await UserModel.updateOne({ discordId: userId, 'profil.cardTheme': expectedThemeId }, update);
}

export function readMemberDailyStatus(userId: string, now = new Date()): Promise<DailyStatusSnapshot> {
  return DailyService.status(userId, now);
}

export function claimMemberDaily(userId: string, displayName: string): Promise<DailyClaimExecution> {
  return DailyService.claim(userId, displayName);
}

export function canManageMemberColorRole(guild: Guild, userId: string): Promise<boolean> {
  return ColorRoleService.canManage(guild, userId);
}

export function applyMemberColorRole(member: GuildMember, variant: ShopVariant): Promise<void> {
  return ColorRoleService.apply(member, variant);
}

export function revokeMemberColorRole(guild: Guild, userId: string, member: GuildMember | null): Promise<void> {
  return ColorRoleService.revoke(guild, userId, member);
}

export async function renderMemberThemePreview(
  userId: string,
  displayName: string,
  theme: ProfileTheme,
  discord: { user: User | null; member: GuildMember | null },
): Promise<Buffer> {
  const account = await UserModel.findOne({ discordId: userId });
  if (account && discord.user) {
    const data = await profileTab.load({ user: discord.user, member: discord.member, account });
    return ProfileCardService.draw(profileTab, data, theme);
  }
  return ProfileCardService.draw(profileTab, { ...(SAMPLES.profil as ProfileData), pseudo: displayName }, theme);
}
