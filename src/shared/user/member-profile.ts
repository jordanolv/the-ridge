import { UserService } from '../../features/user/services/user.service';

export interface MemberProfileAccount {
  bio: string | null;
  registeredAt: Date | null;
}

export const memberProfile = {
  async read(userId: string): Promise<MemberProfileAccount | null> {
    const account = await UserService.getUserByDiscordId(userId);
    return account ? { bio: account.bio ?? null, registeredAt: account.infos?.registeredAt ?? null } : null;
  },
  writeBio: (userId: string, bio: string | null): Promise<boolean> => UserService.updateBio(userId, bio),
};
