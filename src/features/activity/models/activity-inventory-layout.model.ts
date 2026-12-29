import { prop, getModelForClass, index, DocumentType } from '@typegoose/typegoose';

@index({ userId: 1 }, { unique: true })
export class ActivityInventoryLayoutDoc {
  @prop({ required: true }) userId!: string;

  /** Une entrée par case du sac, `''` pour une case vide. */
  @prop({ type: () => [String], default: [] }) slots!: string[];
}

const ActivityInventoryLayoutModel = getModelForClass(ActivityInventoryLayoutDoc, {
  schemaOptions: { collection: 'activity_inventory_layouts', timestamps: true },
});

export type IActivityInventoryLayout = DocumentType<ActivityInventoryLayoutDoc>;
export default ActivityInventoryLayoutModel;
