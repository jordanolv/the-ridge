import { getModelForClass, prop, type DocumentType } from '@typegoose/typegoose';
import { Schema } from 'mongoose';

export class ExpeditionConfigDoc {
  @prop({ required: true, unique: true }) guildId!: string;
  @prop({ type: Schema.Types.Mixed }) rules?: Record<string, unknown>;
}

const ExpeditionConfigModel = getModelForClass(ExpeditionConfigDoc, { schemaOptions: { collection: 'expedition_configs' } });

export type IExpeditionConfig = DocumentType<ExpeditionConfigDoc>;
export default ExpeditionConfigModel;
