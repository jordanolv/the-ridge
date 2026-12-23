import AscensionProfileModel, { type AscensionProfile } from '../models/ascension-profile.model';

export class AscensionProfileRepository {
  static async characterOf(userId: string): Promise<string | null> {
    const profile = await AscensionProfileModel.findOne({ userId }).lean<AscensionProfile | null>();
    return profile?.characterId ?? null;
  }

  static async setCharacter(userId: string, characterId: string): Promise<void> {
    await AscensionProfileModel.updateOne({ userId }, { $set: { characterId } }, { upsert: true });
  }
}
