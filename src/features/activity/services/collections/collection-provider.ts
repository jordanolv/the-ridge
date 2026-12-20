import type { CollectionItem, RarityInfo } from '../../activity.types';

export interface CollectionProvider<Item extends CollectionItem = CollectionItem> {
  id: string;
  label: string;
  rarities(): RarityInfo[];
  items(userId: string): Promise<Item[]>;
}
