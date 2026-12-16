import { prop, getModelForClass, index, DocumentType } from '@typegoose/typegoose';
import type { RankedPlaylist } from '../rl-ranks.types';

export class RlPlaylistRankDoc {
  @prop({ required: true, type: String }) playlist!: RankedPlaylist;
  @prop({ required: true }) tier!: number;
  @prop({ required: true }) division!: number;
  @prop({ required: true }) mmr!: number;
  @prop({ default: 0 }) matches!: number;
  @prop({ default: 0 }) winStreak!: number;
}

export class RlSnapshotDoc {
  @prop({ required: true, type: Date }) takenAt!: Date;
  @prop({ type: Number, default: null }) wins!: number | null;
  @prop({ type: Number, default: null }) mvps!: number | null;
  @prop({ type: () => [RlPlaylistRankDoc], _id: false, default: [] }) ranks!: RlPlaylistRankDoc[];
}

@index({ discordId: 1 }, { unique: true })
@index({ accountId: 1 }, { unique: true })
export class RlLinkDoc {
  @prop({ required: true }) discordId!: string;
  @prop({ required: true }) accountId!: string;
  @prop({ required: true }) epicName!: string;
  @prop({ required: true, type: Date }) linkedAt!: Date;
  @prop({ type: () => RlSnapshotDoc, _id: false, default: null }) baseline!: RlSnapshotDoc | null;
}

const RlLinkModel = getModelForClass(RlLinkDoc, { schemaOptions: { collection: 'rocket_league_links' } });

export type IRlLink = DocumentType<RlLinkDoc>;
export default RlLinkModel;
