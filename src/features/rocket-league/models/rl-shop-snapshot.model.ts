import { prop, getModelForClass, index, DocumentType, Severity, modelOptions } from '@typegoose/typegoose';
import { SHOP_SNAPSHOT_RETENTION_S } from '../rocket-league.constants';
import type { ShopSection } from '../rocket-league.types';

@modelOptions({ options: { allowMixed: Severity.ALLOW } })
@index({ createdAt: 1 }, { expireAfterSeconds: SHOP_SNAPSHOT_RETENTION_S })
export class RlShopSnapshot {
  @prop({ required: true }) day!: string;
  @prop({ required: true }) takenAt!: number;
  @prop({ type: Number, default: null }) endsAt!: number | null;
  @prop({ type: () => Object, default: [] }) sections!: ShopSection[];
  @prop({ default: () => new Date() }) createdAt!: Date;
}

const RlShopSnapshotModel = getModelForClass(RlShopSnapshot, {
  schemaOptions: { collection: 'rocket_league_shop_snapshots' },
});

export type IRlShopSnapshot = DocumentType<RlShopSnapshot>;
export default RlShopSnapshotModel;
