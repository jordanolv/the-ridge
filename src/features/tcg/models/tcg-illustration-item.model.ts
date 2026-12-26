import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';
import { TCG_RARITIES, type TcgRarity } from '../tcg.types';
import {
  TCG_ILLUSTRATION_FRAMINGS,
  TCG_ILLUSTRATION_ITEM_STATUSES,
  type TcgIllustrationFraming,
  type TcgIllustrationItemStatus,
} from '../tcg-illustration.types';

export class TcgIllustrationAssignmentDoc {
  @prop({ required: true }) cardId!: string;
  @prop({ required: true }) assetId!: string;
  @prop({ required: true }) done!: boolean;
}

export class TcgIllustrationAssignedCardDoc {
  @prop({ required: true }) cardId!: string;
  @prop({ required: true }) assetId!: string;
}

@index({ lotId: 1, key: 1 }, { unique: true })
@index({ status: 1, submissionId: 1, updatedAt: 1 })
@index({ submissionId: 1 })
@index({ guildId: 1, memberId: 1 })
export class TcgIllustrationItemDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) lotId!: string;
  @prop({ required: true }) key!: string;
  @prop({ type: String, default: null }) memberId!: string | null;
  @prop({ type: String, default: null }) memberName!: string | null;
  @prop({ required: true }) sceneId!: string;
  @prop({ type: String, default: null }) outfitId!: string | null;
  @prop({ type: String, default: null }) settingId!: string | null;
  @prop({ type: String, enum: TCG_RARITIES, required: true }) rarity!: TcgRarity;
  @prop({ type: String, enum: TCG_ILLUSTRATION_FRAMINGS, required: true }) framing!: TcgIllustrationFraming;
  @prop({ required: true }) variant!: number;
  @prop({ required: true }) attempt!: number;
  @prop({ type: String, enum: TCG_ILLUSTRATION_ITEM_STATUSES, required: true }) status!: TcgIllustrationItemStatus;
  @prop({ required: true }) prompt!: string;
  @prop({ type: () => [String], default: [] }) referenceIds!: string[];
  @prop({ type: String, default: null }) submissionId!: string | null;
  @prop({ type: String, default: null }) candidateFileId!: string | null;
  @prop({ type: String, default: null }) error!: string | null;
  @prop({ default: 0 }) costUsd!: number;
  @prop({ type: () => TcgIllustrationAssignmentDoc, _id: false, default: null }) assignment!: TcgIllustrationAssignmentDoc | null;
  @prop({ type: () => [TcgIllustrationAssignedCardDoc], _id: false, default: [] }) assignedCards!: TcgIllustrationAssignedCardDoc[];
  @prop({ required: true }) updatedAt!: Date;
}

const TcgIllustrationItemModel = getModelForClass(TcgIllustrationItemDoc, { schemaOptions: { collection: 'tcg_illustration_items' } });

export type ITcgIllustrationItem = DocumentType<TcgIllustrationItemDoc>;
export default TcgIllustrationItemModel;
