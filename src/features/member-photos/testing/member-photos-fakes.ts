import { randomUUID } from 'node:crypto';
import type { MemberPhotosRecord, MemberPhotosRepository } from '../repositories/member-photos.repository';

const clone = <T>(value: T): T => structuredClone(value);
const keyOf = (guildId: string, userId: string) => `${guildId}/${userId}`;

export function memoryMemberPhotosRepository(): MemberPhotosRepository & { records: Map<string, MemberPhotosRecord> } {
  const records = new Map<string, MemberPhotosRecord>();
  const get = (guildId: string, userId: string) => records.get(keyOf(guildId, userId)) ?? null;

  return {
    records,
    find: async (guildId, userId) => clone(get(guildId, userId)),
    list: async guildId => clone([...records.values()].filter(record => record.guildId === guildId).sort((a, b) => +b.updatedAt - +a.updatedAt)),
    listAll: async () => clone([...records.values()]),

    async savePhotos(guildId, userId, expectedRevision, photos, at) {
      const current = get(guildId, userId);
      if ((current?.revision ?? null) !== expectedRevision) return false;
      records.set(keyOf(guildId, userId), {
        ...(current ?? { guildId, userId, generation: randomUUID(), createdAt: at }),
        photos: clone(photos),
        revision: (current?.revision ?? 0) + 1,
        review: { status: 'pending' },
        updatedAt: at,
      });
      return true;
    },

    async removeAll(guildId, userId) {
      const current = get(guildId, userId);
      records.delete(keyOf(guildId, userId));
      return clone(current);
    },

    async review(guildId, userId, { generation, revision }, review) {
      const current = get(guildId, userId);
      if (!current || current.generation !== generation || current.revision !== revision) return null;
      current.review = { ...review };
      return clone(current);
    },
  };
}
