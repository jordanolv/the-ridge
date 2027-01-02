import { getModelForClass, prop } from '@typegoose/typegoose';

class ShopAnnouncementState {
  @prop({ required: true }) _id!: string;
  @prop({ type: () => [String], required: true }) announcedItemKeys!: string[];
  @prop() claimedAt?: Date;
}

export class ShopAnnouncement {
  @prop({ required: true }) guildId!: string;
  @prop({ required: true }) channelId!: string;
  @prop({ required: true, unique: true }) messageId!: string;
  @prop({ type: () => [String], required: true }) itemKeys!: string[];
  @prop({ required: true }) postedAt!: Date;
}

export const State = getModelForClass(ShopAnnouncementState, { schemaOptions: { collection: 'shop_announcement_states' } });
export const Announcement = getModelForClass(ShopAnnouncement, { schemaOptions: { collection: 'shop_announcements' } });
