import { getModelForClass, index, modelOptions, prop, Severity, type DocumentType } from '@typegoose/typegoose';
import type { ArenaRoundRecord } from '../arena.ports';
import type { ArenaEditionStatus, ArenaRewards } from '../arena.types';
import type { ArenaMatch, FormatConfig } from '../formats/format.types';

@index({ discipline: 1, number: 1 }, { unique: true })
@index({ status: 1 })
@modelOptions({ options: { allowMixed: Severity.ALLOW } })
export class ArenaEditionDoc {
  @prop({ type: String }) discipline?: string;
  @prop({ required: true }) number!: number;
  @prop({ required: true, type: String }) status!: ArenaEditionStatus;
  @prop({ required: true }) startsAt!: Date;
  @prop() size?: number;
  @prop({ default: true }) fillBots!: boolean;
  @prop({ type: [Number], default: undefined }) matchHours?: number[];
  @prop({ type: Object }) formatConfig?: FormatConfig;
  @prop({ type: Object }) settings?: unknown;
  @prop({ type: String }) format?: string;
  @prop({ type: Object }) config?: Record<string, unknown>;
  @prop() roundHour?: number;
  @prop() bracketSize?: number;
  @prop({ required: true, type: Object }) rewards!: ArenaRewards;
  @prop({ type: [Object], default: [] }) registrations!: Record<string, unknown>[];
  @prop({ type: [Object], default: [] }) entrants!: Record<string, unknown>[];
  @prop({ type: [Object], default: [] }) matches!: ArenaMatch[];
  @prop({ type: [Object], default: [] }) rounds!: ArenaRoundRecord[];
  @prop({ type: Date, default: null }) awardsAt!: Date | null;
  @prop({ type: Date, default: null }) rewardsPaidAt!: Date | null;
  @prop({ type: Date, default: null }) finishedAt!: Date | null;
  @prop({ type: Date, default: null }) deletedAt!: Date | null;
  @prop({ required: true }) engineVersion!: number;
  @prop({ default: 0 }) revision!: number;
  createdAt!: Date;
}

const ArenaEditionModel = getModelForClass(ArenaEditionDoc, {
  schemaOptions: { collection: 'kickoff_editions', timestamps: true, minimize: false },
});

export type IArenaEdition = DocumentType<ArenaEditionDoc>;
export default ArenaEditionModel;
