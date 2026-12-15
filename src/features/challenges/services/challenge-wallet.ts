import { mintToPlayer } from '../../../shared/economy/wallet';
import { ChallengeWallet } from '../challenge.types';

export const ChallengeUserWallet: ChallengeWallet = {
  credit: mintToPlayer,
};
