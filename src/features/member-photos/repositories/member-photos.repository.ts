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
  createdAt: Date;
  updatedAt: Date;
}

export interface MemberPhotosRepository {
  find(guildId: string, userId: string): Promise<MemberPhotosRecord | null>;
  list(guildId: string): Promise<MemberPhotosRecord[]>;
  listAll(): Promise<MemberPhotosRecord[]>;
  /**
   * Remplace la liste des photos si personne n'y a touché depuis la lecture (`expectedRevision`, `null` : aucune fiche),
   * monte la révision et remet la validation en attente. `false` : un autre envoi est passé entre-temps.
   */
  savePhotos(guildId: string, userId: string, expectedRevision: number | null, photos: MemberPhotoRecord[], at: Date): Promise<boolean>;
  removeAll(guildId: string, userId: string): Promise<MemberPhotosRecord | null>;
  /** `null` si la révision a changé depuis l'affichage : une photo remplacée entre-temps n'est jamais validée. */
  review(guildId: string, userId: string, revision: number, review: Required<MemberPhotosReviewRecord>): Promise<MemberPhotosRecord | null>;
}

const DUPLICATE_KEY = 11000;

const lean = (query: { lean(): unknown }) => query.lean() as Promise<MemberPhotosRecord | null>;

export const mongoMemberPhotosRepository: MemberPhotosRepository = {
  find: (guildId, userId) => lean(MemberPhotosModel.findOne({ guildId, userId })),

  list: guildId => MemberPhotosModel.find({ guildId }).sort({ updatedAt: -1 }).lean() as Promise<MemberPhotosRecord[]>,

  listAll: () => MemberPhotosModel.find({}, { guildId: 1, userId: 1, photos: 1 }).lean() as Promise<MemberPhotosRecord[]>,

  async savePhotos(guildId, userId, expectedRevision, photos, at) {
    if (expectedRevision === null) {
      return MemberPhotosModel.create({ guildId, userId, photos, revision: 1, review: { status: 'pending' }, createdAt: at, updatedAt: at }).then(
        () => true,
        (error: { code?: number }) => {
          if (error?.code === DUPLICATE_KEY) return false;
          throw error;
        },
      );
    }
    const updated = await MemberPhotosModel.updateOne(
      { guildId, userId, revision: expectedRevision },
      { $set: { photos, review: { status: 'pending' }, updatedAt: at }, $inc: { revision: 1 } },
    );
    return updated.modifiedCount === 1;
  },

  removeAll: (guildId, userId) => lean(MemberPhotosModel.findOneAndDelete({ guildId, userId })),

  review: (guildId, userId, revision, review) =>
    lean(MemberPhotosModel.findOneAndUpdate({ guildId, userId, revision }, { $set: { review } }, { new: true })),
};
