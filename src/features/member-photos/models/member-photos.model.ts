import { getModelForClass, index, prop } from '@typegoose/typegoose';

class MemberPhotoFile {
  @prop({ required: true })
  slot!: number;

  @prop({ required: true })
  fileId!: string;

  @prop({ required: true })
  width!: number;

  @prop({ required: true })
  height!: number;

  @prop({ required: true })
  bytes!: number;

  @prop({ required: true })
  uploadedAt!: Date;
}

class MemberPhotosReview {
  @prop({ required: true, enum: ['pending', 'approved', 'rejected'] })
  status!: 'pending' | 'approved' | 'rejected';

  @prop()
  revision?: number;

  @prop()
  reviewerId?: string;

  @prop()
  reviewedAt?: Date;
}

@index({ guildId: 1, userId: 1 }, { unique: true })
export class MemberPhotos {
  @prop({ required: true })
  guildId!: string;

  @prop({ required: true })
  userId!: string;

  @prop({ type: () => [MemberPhotoFile], _id: false, default: [] })
  photos!: MemberPhotoFile[];

  @prop({ required: true })
  generation!: string;

  @prop({ default: 0 })
  revision!: number;

  @prop({ type: () => MemberPhotosReview, _id: false })
  review?: MemberPhotosReview;

  @prop({ required: true })
  createdAt!: Date;

  @prop({ required: true })
  updatedAt!: Date;
}

const MemberPhotosModel = getModelForClass(MemberPhotos, { schemaOptions: { collection: 'member_photos' } });

export default MemberPhotosModel;
