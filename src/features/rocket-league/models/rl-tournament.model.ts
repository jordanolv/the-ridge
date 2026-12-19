import { prop, getModelForClass, index, DocumentType } from '@typegoose/typegoose';
import { TOURNAMENT_RETENTION_S } from '../rocket-league.constants';

@index({ key: 1 }, { unique: true })
@index({ startsAt: 1 }, { expireAfterSeconds: TOURNAMENT_RETENTION_S })
export class RlTournament {
  @prop({ required: true }) key!: string;
  @prop({ required: true }) startsAt!: Date;
  @prop({ required: true }) title!: string;
  @prop({ required: true }) mode!: string;
  @prop({ required: true }) teamSize!: number;
  @prop({ type: Date, default: null }) secondChanceAt!: Date | null;
  @prop({ default: false }) estimated!: boolean;
  @prop({ type: () => [String], default: [] }) participants!: string[];
  @prop({ type: () => [String], default: [] }) secondChanceParticipants!: string[];
  @prop({ type: String, default: null }) announcementChannelId!: string | null;
  @prop({ type: String, default: null }) announcementMessageId!: string | null;
  @prop({ type: String, default: null }) announcementRoleId!: string | null;
  @prop({ type: Date, default: null }) announcedAt!: Date | null;
  @prop({ type: Date, default: null }) announcementDeletionClaimedAt!: Date | null;
  @prop({ type: Date, default: null }) announcementDeletedAt!: Date | null;
  @prop({ default: false }) fictiveSecondChance!: boolean;
}

const RlTournamentModel = getModelForClass(RlTournament, {
  schemaOptions: { collection: 'rocket_league_tournaments', timestamps: true },
});

export const RlTestTournamentModel = getModelForClass(RlTournament, {
  schemaOptions: { collection: 'rocket_league_test_tournaments', timestamps: true },
  options: { customName: 'RlTestTournament' },
});

export type IRlTournament = DocumentType<RlTournament>;
export default RlTournamentModel;
