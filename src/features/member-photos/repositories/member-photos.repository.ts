import MemberPhotosModel from '../models/member-photos.model';

export interface MemberPhotoRecord {
  slot: number;
  fileId: string;
  width: number;
  height: number;
  bytes: number;
  uploadedAt: Date;
}

export interface MemberPhotosReviewRecord {
  status: 'pending' | 'approved' | 'rejected';
  revision?: number;
  reviewerId?: string;
  reviewedAt?: Date;
}

export interface MemberPhotosRecord {
  guildId: string;
  userId: string;
  photos: MemberPhotoRecord[];
  revision: number;
  review?: MemberPhotosReviewRecord;
  minorFlag?: { by: string; at: Date } | null;
  minorReportedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MemberPhotosRepository {
  find(guildId: string, userId: string): Promise<MemberPhotosRecord | null>;
  list(guildId: string): Promise<MemberPhotosRecord[]>;
  listAll(): Promise<MemberPhotosRecord[]>;
  /** Pose la photo de l'emplacement, monte la révision et remet la validation en attente, d'un seul geste. Rend l'état d'avant. */
  putPhoto(guildId: string, userId: string, photo: MemberPhotoRecord, at: Date): Promise<MemberPhotosRecord | null>;
  removeAll(guildId: string, userId: string): Promise<MemberPhotosRecord | null>;
  /** `null` si la révision a changé depuis l'affichage : une photo remplacée entre-temps n'est jamais validée. */
  review(guildId: string, userId: string, revision: number, review: Required<MemberPhotosReviewRecord>): Promise<MemberPhotosRecord | null>;
  setMinorFlag(guildId: string, userId: string, flag: { by: string; at: Date } | null): Promise<MemberPhotosRecord | null>;
  /** `true` la première fois seulement : le signalement d'un mineur connu part une fois par dépôt. */
  markMinorReported(guildId: string, userId: string, at: Date): Promise<boolean>;
}

const lean = (query: { lean(): unknown }) => query.lean() as Promise<MemberPhotosRecord | null>;

export const mongoMemberPhotosRepository: MemberPhotosRepository = {
  find: (guildId, userId) => lean(MemberPhotosModel.findOne({ guildId, userId })),

  list: guildId => MemberPhotosModel.find({ guildId }).sort({ updatedAt: -1 }).lean() as Promise<MemberPhotosRecord[]>,

  listAll: () => MemberPhotosModel.find({}, { guildId: 1, userId: 1, photos: 1 }).lean() as Promise<MemberPhotosRecord[]>,

  async putPhoto(guildId, userId, photo, at) {
    const others = { $filter: { input: { $ifNull: ['$photos', []] }, cond: { $ne: ['$$this.slot', photo.slot] } } };
    return (await MemberPhotosModel.collection.findOneAndUpdate(
      { guildId, userId },
      [
        {
          $set: {
            guildId,
            userId,
            photos: { $concatArrays: [others, [{ $literal: photo }]] },
            revision: { $add: [{ $ifNull: ['$revision', 0] }, 1] },
            review: { $literal: { status: 'pending' } },
            createdAt: { $ifNull: ['$createdAt', at] },
            updatedAt: at,
          },
        },
      ],
      { upsert: true, returnDocument: 'before' },
    )) as unknown as MemberPhotosRecord | null;
  },

  removeAll: (guildId, userId) => lean(MemberPhotosModel.findOneAndDelete({ guildId, userId })),

  review: (guildId, userId, revision, review) =>
    lean(MemberPhotosModel.findOneAndUpdate({ guildId, userId, revision }, { $set: { review } }, { new: true })),

  setMinorFlag: (guildId, userId, flag) => lean(MemberPhotosModel.findOneAndUpdate({ guildId, userId }, { $set: { minorFlag: flag } }, { new: true })),

  async markMinorReported(guildId, userId, at) {
    const result = await MemberPhotosModel.updateOne({ guildId, userId, minorReportedAt: null }, { $set: { minorReportedAt: at } });
    return result.modifiedCount === 1;
  },
};
