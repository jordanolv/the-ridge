import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';

export class TcgIllustrationConsentDoc {
  @prop({ required: true }) version!: string;
  @prop({ required: true }) confirmedBy!: string;
  @prop({ required: true }) confirmedAt!: Date;
}

@index({ guildId: 1, memberId: 1 }, { unique: true })
export class TcgIllustrationSubjectDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) memberId!: string;
  @prop({ required: true }) displayName!: string;
  @prop({ type: () => TcgIllustrationConsentDoc, _id: false, required: true }) consent!: TcgIllustrationConsentDoc;
  @prop({ type: () => [String], default: [] }) photoIds!: string[];
}

const TcgIllustrationSubjectModel = getModelForClass(TcgIllustrationSubjectDoc, { schemaOptions: { collection: 'tcg_illustration_subjects', timestamps: true } });

export type ITcgIllustrationSubject = DocumentType<TcgIllustrationSubjectDoc>;
export default TcgIllustrationSubjectModel;
