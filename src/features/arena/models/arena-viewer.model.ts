import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';

@index({ userId: 1 }, { unique: true })
export class ArenaViewerDoc {
  @prop({ required: true }) userId!: string;
  @prop({ default: true }) antiSpoiler!: boolean;
  @prop({ type: [String], default: [] }) revealed!: string[];
}

const ArenaViewerModel = getModelForClass(ArenaViewerDoc, {
  schemaOptions: { collection: 'kickoff_viewers', timestamps: true },
});

export type IKickoffViewer = DocumentType<ArenaViewerDoc>;
export default ArenaViewerModel;
