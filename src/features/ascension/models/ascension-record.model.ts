import { prop, getModelForClass, index, DocumentType } from '@typegoose/typegoose';

@index({ userId: 1, courseId: 1 }, { unique: true })
@index({ courseId: 1, bestMs: 1, achievedAt: 1 })
export class AscensionRecord {
  @prop({ required: true })
  userId!: string;

  @prop({ required: true })
  courseId!: string;

  @prop({ required: true })
  displayName!: string;

  @prop()
  bestMs?: number;

  @prop()
  characterId?: string;

  @prop()
  achievedAt?: Date;

  @prop({ default: 0 })
  finishedRuns!: number;
}

const AscensionRecordModel = getModelForClass(AscensionRecord, {
  schemaOptions: { collection: 'ascension_records', timestamps: true },
});

export type IAscensionRecord = DocumentType<AscensionRecord>;
export default AscensionRecordModel;
