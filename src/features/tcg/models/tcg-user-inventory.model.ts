import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';

export class TcgOwnedCard {
  @prop({ required: true }) cardId!: string;
  @prop({ default: 1 }) count!: number;
  @prop({ required: true }) firstObtainedAt!: Date;
}

export class TcgBoosterStock {
  @prop({ required: true }) boosterId!: string;
  @prop({ default: 0 }) count!: number;
}

export class TcgOpenedCardReceipt {
  @prop({ required: true }) cardId!: string;
  @prop({ required: true }) firstCopy!: boolean;
}

export class TcgOpeningReceipt {
  @prop({ required: true }) requestId!: string;
  @prop({ required: true }) openingId!: string;
  @prop({ type: () => [TcgOpenedCardReceipt], _id: false, default: [] }) cards!: TcgOpenedCardReceipt[];
  @prop({ required: true }) openedAt!: Date;
}

@index({ guildId: 1, userId: 1 }, { unique: true })
export class TcgUserInventoryDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) userId!: string;
  @prop({ type: () => [TcgOwnedCard], _id: false, default: [] }) cards!: TcgOwnedCard[];
  @prop({ type: () => [TcgBoosterStock], _id: false, default: [] }) boosters!: TcgBoosterStock[];
  @prop({ default: 0 }) transitionBoosters!: number;
  @prop({ default: 0 }) fragments!: number;
  @prop({ type: () => [String], default: [] }) receipts!: string[];
  /** Incrémenté à chaque écriture de `cards` : deux ouvertures simultanées ne s'écrasent pas. */
  @prop({ default: 0 }) revision!: number;
  @prop({ type: () => [TcgOpeningReceipt], _id: false, default: [] }) openings!: TcgOpeningReceipt[];
}

const TcgUserInventoryModel = getModelForClass(TcgUserInventoryDoc, {
  schemaOptions: { collection: 'tcg_user_inventory', timestamps: true },
});

export type ITcgUserInventory = DocumentType<TcgUserInventoryDoc>;
export default TcgUserInventoryModel;
