import { prop, getModelForClass, DocumentType } from '@typegoose/typegoose';

export class AscensionProfile {
  @prop({ required: true, unique: true })
  userId!: string;

  @prop({ required: true })
  characterId!: string;
}

const AscensionProfileModel = getModelForClass(AscensionProfile, {
  schemaOptions: { collection: 'ascension_profiles', timestamps: true },
});

export type IAscensionProfile = DocumentType<AscensionProfile>;
export default AscensionProfileModel;
