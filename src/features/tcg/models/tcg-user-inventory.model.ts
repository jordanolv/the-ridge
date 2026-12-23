import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';

export class TcgOwnedCard {
  @prop({ required: true }) cardId!: string;
  @prop({ default: 1 }) count!: number;
  @prop({ required: true }) firstObtainedAt!: Date;
}

export class TcgSetBoosters {
  @prop({ required: true }) setId!: string;
  @prop({ default: 0 }) count!: number;
}

@index({ guildId: 1, userId: 1 }, { unique: true })
export class TcgUserInventoryDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) userId!: string;
  @prop({ type: () => [TcgOwnedCard], _id: false, default: [] }) cards!: TcgOwnedCard[];
  @prop({ type: () => [TcgSetBoosters], _id: false, default: [] }) setBoosters!: TcgSetBoosters[];
  @prop({ default: 0 }) transitionBoosters!: number;
  @prop({ default: 0 }) fragments!: number;
  @prop({ type: () => [String], default: [] }) receipts!: string[];
}

const TcgUserInventoryModel = getModelForClass(TcgUserInventoryDoc, {
  schemaOptions: { collection: 'tcg_user_inventory', timestamps: true },
});

export type ITcgUserInventory = DocumentType<TcgUserInventoryDoc>;
export default TcgUserInventoryModel;
