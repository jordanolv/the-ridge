import { UserService } from '../../user/services/user.service';
import { ChallengeWallet } from '../challenge.types';

export const ChallengeUserWallet: ChallengeWallet = {
  async credit(userId, amount, reason) {
    if (!(await UserService.getUserByDiscordId(userId))) throw new Error('compte joueur introuvable');
    await UserService.updateUserMoney(userId, amount, reason, 'mint');
  },
};
