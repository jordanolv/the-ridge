import UserModel from '../../features/user/models/user.model';

export interface GeneralLeader {
  userId: string;
  level: number;
  exp: number;
}

export async function findGeneralLeader(): Promise<GeneralLeader | null> {
  const top = await UserModel.findOne({ 'profil.exp': { $gt: 0 } }, { discordId: 1, 'profil.exp': 1, 'profil.lvl': 1 })
    .sort({ 'profil.exp': -1, discordId: 1 })
    .lean();
  if (!top) return null;
  return { userId: top.discordId, level: top.profil?.lvl ?? 1, exp: top.profil?.exp ?? 0 };
}
