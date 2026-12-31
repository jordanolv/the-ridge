import { AscensionProfileRepository } from '../../features/ascension/repositories/ascension-profile.repository';
import { ShopRentalRepository } from '../../features/shop/repositories/shop-rental.repository';
import { DEFAULT_CHARACTER_ID, SKINS, SKIN_ITEM } from './skins';

export async function activeSkinOf(userId: string) {
  const rental = await ShopRentalRepository.findActive(userId, SKIN_ITEM.id);
  const skin = SKINS.find(entry => entry.id === rental?.variantId);
  if (!rental || !skin || rental.expiresAt.getTime() <= Date.now()) return null;
  return { id: skin.id, expiresAt: rental.expiresAt.getTime() };
}

export async function resolveCharacter(userId: string) {
  const [stored, activeSkin] = await Promise.all([AscensionProfileRepository.characterOf(userId), activeSkinOf(userId)]);
  if (stored && stored !== DEFAULT_CHARACTER_ID && stored !== activeSkin?.id) {
    await AscensionProfileRepository.resetIfEquipped(userId, stored);
  }
  return { characterId: stored === activeSkin?.id ? stored : DEFAULT_CHARACTER_ID, activeSkin };
}

export async function prepareSkinRental(userId: string, variantId: string) {
  const stored = await AscensionProfileRepository.characterOf(userId);
  if (stored && stored !== DEFAULT_CHARACTER_ID && stored !== variantId) {
    await AscensionProfileRepository.resetIfEquipped(userId, stored);
  }
}

export async function revokeSkin(userId: string, variantId: string) {
  if ((await activeSkinOf(userId))?.id !== variantId) {
    await AscensionProfileRepository.resetIfEquipped(userId, variantId);
  }
}
