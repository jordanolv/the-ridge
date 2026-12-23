import ActivityPanelModel from '../models/activity-panel.model';
import type { ActivityPanelRecord, ActivityPanelStore } from '../services/activity-panel.service';

const toRecord = ({ guildId, channelId, messageId, signature }: ActivityPanelRecord): ActivityPanelRecord => ({ guildId, channelId, messageId, signature });

export const ActivityPanelRepository: ActivityPanelStore = {
  async find(channelId) {
    const doc = await ActivityPanelModel.findOne({ channelId }).lean();
    return doc ? toRecord(doc) : null;
  },

  async all() {
    return (await ActivityPanelModel.find().lean()).map(toRecord);
  },

  async save(record) {
    await ActivityPanelModel.updateOne({ channelId: record.channelId }, { $set: record }, { upsert: true });
  },

  async remove(channelId) {
    await ActivityPanelModel.deleteOne({ channelId });
  },
};
