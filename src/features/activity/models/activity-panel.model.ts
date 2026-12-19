import { prop, getModelForClass, index, DocumentType } from '@typegoose/typegoose';

@index({ channelId: 1 }, { unique: true })
export class ActivityPanelDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) channelId!: string;
  @prop({ required: true }) messageId!: string;
  @prop({ required: true }) signature!: string;
}

const ActivityPanelModel = getModelForClass(ActivityPanelDoc, {
  schemaOptions: { collection: 'activity_panels', timestamps: true },
});

export type IActivityPanel = DocumentType<ActivityPanelDoc>;
export default ActivityPanelModel;
