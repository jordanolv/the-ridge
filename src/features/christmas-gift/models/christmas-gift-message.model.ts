import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';

@index({ guildId: 1 }, { unique: true })
export class ChristmasGiftMessageDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ type: String, default: null }) channelId!: string | null;
  @prop({ type: String, default: null }) messageId!: string | null;
  @prop({ type: String, default: null }) signature!: string | null;
}

const ChristmasGiftMessageModel = getModelForClass(ChristmasGiftMessageDoc, {
  schemaOptions: { collection: 'christmas_gift_messages', timestamps: true, minimize: false },
});

export type IChristmasGiftMessage = DocumentType<ChristmasGiftMessageDoc>;
export default ChristmasGiftMessageModel;
