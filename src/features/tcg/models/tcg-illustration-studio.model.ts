import { getModelForClass, prop, type DocumentType } from '@typegoose/typegoose';
import { Schema } from 'mongoose';
import type { TcgIllustrationCatalog, TcgIllustrationGeneration } from '../tcg-illustration.types';

export class TcgIllustrationStudioDoc {
  @prop({ required: true, unique: true }) guildId!: string;
  @prop({ type: Schema.Types.Mixed }) catalog?: TcgIllustrationCatalog;
  @prop({ type: Schema.Types.Mixed }) generation?: TcgIllustrationGeneration;
  @prop({ type: () => [String], default: [] }) styleReferenceIds!: string[];
}

const TcgIllustrationStudioModel = getModelForClass(TcgIllustrationStudioDoc, { schemaOptions: { collection: 'tcg_illustration_studios', timestamps: true } });

export type ITcgIllustrationStudio = DocumentType<TcgIllustrationStudioDoc>;
export default TcgIllustrationStudioModel;
