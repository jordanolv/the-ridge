import { getTheme } from '../../features/user/services/profile-card/engine/themes';
import { UserService } from '../../features/user/services/user.service';
import { DEFAULT_CARD_LOOK, type CardLook } from '../visual-identity/card-look';

/** La DA des images demandées par ce membre : celle du design de carte qu'il a équipé. Une lecture ratée rend la DA par défaut. */
export async function memberCardLook(userId: string): Promise<CardLook> {
  const themeId = await UserService.cardThemeOf(userId).catch(() => null);
  return themeId ? getTheme(themeId).look : DEFAULT_CARD_LOOK;
}
