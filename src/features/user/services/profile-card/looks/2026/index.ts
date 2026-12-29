import type { ImageSource } from '../../engine/assets';
import { iconImages } from './assets';
import type { TabLook } from './look';
import { activityLook2026 } from './tabs/activity';
import { gamesLook2026 } from './tabs/games';
import { inventoryLook2026 } from './tabs/inventory';
import { peakHuntersLook2026 } from './tabs/peak-hunters';
import { profileLook2026 } from './tabs/profile';

export const LOOK_2026_TABS: Readonly<Record<string, TabLook<any>>> = {
  profil: profileLook2026,
  activite: activityLook2026,
  jeux: gamesLook2026,
  'peak-hunters': peakHuntersLook2026,
  inventaire: inventoryLook2026,
};

export const look2026Images = (): ImageSource[] => iconImages();
