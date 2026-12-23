import { isValidObjectId } from 'mongoose';
import TcgAssetModel from '../models/tcg-asset.model';
import type { TcgAssetStore } from '../services/tcg-catalog.service';
import type { TcgImageType } from '../tcg.types';

export interface TcgAssetContent {
  data: Buffer;
  contentType: TcgImageType;
  sha256: string;
}

export const TcgAssetRepository: TcgAssetStore & { read(assetId: string): Promise<TcgAssetContent | null> } = {
  async save(guildId, asset) {
    const doc = await TcgAssetModel.create({ guildId, ...asset, byteSize: asset.data.length });
    return String(doc._id);
  },

  async contentType(guildId, assetId) {
    if (!isValidObjectId(assetId)) return null;
    const doc = await TcgAssetModel.findOne({ _id: assetId, guildId }, { contentType: 1 }).lean<{ contentType: TcgImageType }>();
    return doc?.contentType ?? null;
  },

  async remove(guildId, assetId) {
    if (isValidObjectId(assetId)) await TcgAssetModel.deleteOne({ _id: assetId, guildId });
  },

  async read(assetId) {
    if (!isValidObjectId(assetId)) return null;
    const doc = await TcgAssetModel.findById(assetId, { data: 1, contentType: 1, sha256: 1 });
    if (!doc) return null;
    const data = Buffer.from(doc.data);
    return { data, contentType: doc.contentType, sha256: doc.sha256 };
  },
};
