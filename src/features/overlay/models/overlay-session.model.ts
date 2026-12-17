import { prop, getModelForClass, index, DocumentType } from '@typegoose/typegoose';

@index({ sessionId: 1 }, { unique: true })
@index({ discordId: 1 })
@index({ expiresAt: 1 }, { expireAfterSeconds: 0 })
export class OverlaySession {
  @prop({ required: true }) sessionId!: string;
  @prop({ required: true }) discordId!: string;
  @prop({ required: true }) name!: string;
  @prop({ required: true, type: Date }) createdAt!: Date;
  @prop({ required: true, type: Date }) lastSeenAt!: Date;
  @prop({ required: true, type: Date }) expiresAt!: Date;
  @prop({ type: Date, default: null }) revokedAt!: Date | null;
}

const OverlaySessionModel = getModelForClass(OverlaySession, {
  schemaOptions: { collection: 'overlay_sessions' },
});

export type IOverlaySession = DocumentType<OverlaySession>;
export default OverlaySessionModel;
