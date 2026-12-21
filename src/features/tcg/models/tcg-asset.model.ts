import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';
import { TCG_IMAGE_TYPES, type TcgImageType } from '../tcg.types';

@index({ guildId: 1, sha256: 1 })
export class TcgAssetDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ type: Buffer, required: true }) data!: Buffer;
  @prop({ type: String, enum: TCG_IMAGE_TYPES, required: true }) contentType!: TcgImageType;
  @prop({ required: true }) sha256!: string;
  @prop({ required: true }) byteSize!: number;
}

const TcgAssetModel = getModelForClass(TcgAssetDoc, { schemaOptions: { collection: 'tcg_assets', timestamps: true } });

export type ITcgAsset = DocumentType<TcgAssetDoc>;
export default TcgAssetModel;
