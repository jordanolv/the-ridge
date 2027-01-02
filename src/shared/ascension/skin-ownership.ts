import { UserService } from '../../features/user/services/user.service';
import { SKINS } from './skins';

export const skinOwnership = {
  async ownedIds(userId: string): Promise<string[]> {
    const owned = await UserService.ownedAscensionSkins(userId);
    return SKINS.filter(skin => owned.includes(skin.id)).map(skin => skin.id);
  },

  buyForever(userId: string, skinId: string, amount: number, receipt: string) {
    const skin = SKINS.find(entry => entry.id === skinId);
    if (!skin || skin.price === null || amount !== skin.price) throw new Error('Skin Ascension indisponible');
    return UserService.buyAscensionSkinForever(userId, skinId, amount, receipt);
  },
};
