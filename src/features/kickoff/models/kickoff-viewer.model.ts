import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';

@index({ userId: 1 }, { unique: true })
export class KickoffViewerDoc {
  @prop({ required: true }) userId!: string;
  @prop({ default: true }) antiSpoiler!: boolean;
  @prop({ type: [String], default: [] }) revealed!: string[];
}

const KickoffViewerModel = getModelForClass(KickoffViewerDoc, {
  schemaOptions: { collection: 'kickoff_viewers', timestamps: true },
});

export type IKickoffViewer = DocumentType<KickoffViewerDoc>;
export default KickoffViewerModel;
