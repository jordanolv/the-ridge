import { getModelForClass, index, prop } from '@typegoose/typegoose';

class ShopAnnouncementState {
  @prop({ required: true }) _id!: string;
  @prop({ type: () => [String], required: true }) announcedItemKeys!: string[];
  @prop() claimedAt?: Date;
}

@index({ guildId: 1, deletedAt: 1, expiresAt: 1 })
export class ShopAnnouncement {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) channelId!: string;
  @prop({ required: true, unique: true }) messageId!: string;
  @prop({ type: () => [String], required: true }) itemKeys!: string[];
  @prop({ required: true }) postedAt!: Date;
  @prop({ required: true }) expiresAt!: Date;
  @prop() deletedAt?: Date;
  @prop() deletionClaimedAt?: Date;
}

export const State = getModelForClass(ShopAnnouncementState, { schemaOptions: { collection: 'shop_announcement_states' } });
export const Announcement = getModelForClass(ShopAnnouncement, { schemaOptions: { collection: 'shop_announcements' } });
