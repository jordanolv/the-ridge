import { getModelForClass, index, prop, type DocumentType } from '@typegoose/typegoose';
import { TCG_ILLUSTRATION_FILE_KINDS, type TcgIllustrationFileKind } from '../services/tcg-illustration.store';

/** Fichiers privés de l'atelier (photos de membres, références, candidates) : jamais servis par la route publique des illustrations. */
@index({ guildId: 1, kind: 1, ownerKey: 1 }, { unique: true, partialFilterExpression: { kind: 'candidate' } })
export class TcgIllustrationFileDoc {
  @prop({ required: true }) guildId!: string;
  @prop({ type: String, enum: TCG_ILLUSTRATION_FILE_KINDS, required: true }) kind!: TcgIllustrationFileKind;
  @prop({ required: true }) ownerKey!: string;
  @prop({ type: Buffer, required: true }) data!: Buffer;
  @prop({ required: true }) contentType!: string;
  @prop({ required: true }) byteSize!: number;
  @prop({ required: true }) width!: number;
  @prop({ required: true }) height!: number;
  @prop({ required: true }) createdAt!: Date;
}

const TcgIllustrationFileModel = getModelForClass(TcgIllustrationFileDoc, { schemaOptions: { collection: 'tcg_illustration_files' } });

export type ITcgIllustrationFile = DocumentType<TcgIllustrationFileDoc>;
export default TcgIllustrationFileModel;
