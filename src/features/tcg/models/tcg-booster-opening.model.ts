import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';
import { TCG_RARITIES, type TcgRarity } from '../tcg.types';
import type { TcgBoosterSource, TcgOpeningRefusal, TcgPublishStatus } from '../services/tcg-opening.store';

export class TcgOpeningCardDoc {
  @prop({ required: true }) cardId!: string;
  @prop({ type: String, enum: TCG_RARITIES, required: true }) rarity!: TcgRarity;
  @prop({ default: false }) firstCopy!: boolean;
}

@index({ guildId: 1, userId: 1, requestId: 1 }, { unique: true })
@index({ state: 1, createdAt: 1 })
@index({ publishStatus: 1, nextAttemptAt: 1 })
export class TcgBoosterOpeningDoc {
  @prop({ required: true, unique: true }) openingId!: string;
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) userId!: string;
  @prop({ required: true }) requestId!: string;
  @prop({ required: true }) boosterId!: string;
  @prop({ type: String, required: true }) source!: TcgBoosterSource;
  @prop({ type: String, required: true }) state!: 'opening' | 'opened' | 'refused';
  @prop({ type: String, default: null }) refusal!: TcgOpeningRefusal | null;
  @prop({ type: () => [TcgOpeningCardDoc], _id: false, default: [] }) cards!: TcgOpeningCardDoc[];
  @prop({ required: true }) createdAt!: Date;
  @prop({ type: String, default: null }) publishStatus!: TcgPublishStatus | null;
  @prop({ type: Date, default: null }) publishDeadlineAt!: Date | null;
  @prop({ type: Date, default: null }) revealedAt!: Date | null;
  @prop({ default: 0 }) publishAttempts!: number;
  @prop({ type: Date, default: null }) publishLeaseUntil!: Date | null;
  @prop({ type: Date, default: null }) firstPublishAttemptAt!: Date | null;
  @prop({ type: Date, default: null }) nextAttemptAt!: Date | null;
  @prop({ type: String, default: null }) publishChannelId!: string | null;
  @prop({ type: String, default: null }) publishedMessageId!: string | null;
  @prop({ type: String, default: null }) publishError!: string | null;
}

const TcgBoosterOpeningModel = getModelForClass(TcgBoosterOpeningDoc, { schemaOptions: { collection: 'tcg_booster_openings' } });

export type ITcgBoosterOpening = DocumentType<TcgBoosterOpeningDoc>;
export default TcgBoosterOpeningModel;
