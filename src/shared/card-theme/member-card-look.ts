import { getTheme } from '../../features/user/services/profile-card/engine/themes';
import { UserService } from '../../features/user/services/user.service';
import { DEFAULT_CARD_LOOK, type CardLook } from '../visual-identity/card-look';

export function cardLookOfTheme(themeId: string | null | undefined): CardLook {
  return themeId ? getTheme(themeId).look : DEFAULT_CARD_LOOK;
}

/** La DA des images demandées par ce membre : celle du design de carte qu'il a équipé. Une lecture ratée rend la DA par défaut. */
export async function memberCardLook(
  userId: string,
  readCardTheme: (userId: string) => Promise<string | null> = id => UserService.cardThemeOf(id),
): Promise<CardLook> {
  return cardLookOfTheme(await readCardTheme(userId).catch(() => null));
}
