import { prop, getModelForClass, DocumentType } from '@typegoose/typegoose';
import type { ExpeditionTier, MountainRarity } from '../types/peak-hunters.types';

export class UnlockedMountain {
  @prop({ required: true })
  mountainId!: string;

  @prop({ required: true })
  unlockedAt!: Date;

  @prop({ type: () => String, default: 'common' })
  rarity?: MountainRarity;
}

export class PackOpeningReceiptCard {
  @prop({ required: true })
  mountainId!: string;

  @prop({ type: () => String, required: true })
  rarity!: MountainRarity;

  @prop({ required: true })
  isDuplicate!: boolean;

  @prop({ default: 0 })
  fragmentsGained!: number;

  @prop({ default: 0 })
  expeditionsAwarded!: number;
}

export class PackOpeningReceipt {
  @prop({ required: true })
  openingId!: string;

  @prop({ required: true })
  requestId!: string;

  @prop({ type: () => String, required: true })
  tier!: ExpeditionTier;

  @prop({ type: () => [PackOpeningReceiptCard], _id: false, default: [] })
  cards!: PackOpeningReceiptCard[];

  @prop({ required: true })
  openedAt!: Date;
}

export class ExpeditionLaunchReceipt {
  @prop({ required: true })
  requestId!: string;

  @prop({ type: () => String, required: true })
  tier!: ExpeditionTier;

  @prop({ type: () => [PackOpeningReceiptCard], _id: false, default: [] })
  cards!: PackOpeningReceiptCard[];

  @prop({ required: true })
  launchedAt!: Date;
}

export class StockConversionReceipt {
  @prop({ required: true })
  receipt!: string;

  @prop({ default: 0 }) sentierPacks!: number;
  @prop({ default: 0 }) falaisePacks!: number;
  @prop({ default: 0 }) sommetPacks!: number;
  @prop({ default: 0 }) sentierTickets!: number;
  @prop({ default: 0 }) falaiseTickets!: number;
  @prop({ default: 0 }) sommetTickets!: number;
  @prop({ default: 0 }) fragments!: number;
  @prop({ default: 0 }) mountains!: number;

  @prop({ required: true })
  convertedAt!: Date;
}

export class UserMountains {
  @prop({ required: true, unique: true })
  userId!: string;

  @prop({ type: () => [UnlockedMountain], default: [] })
  unlockedMountains!: UnlockedMountain[];

  /** Expéditions Sentier disponibles */
  @prop({ default: 0 })
  sentierTickets!: number;

  /** Expéditions Falaise disponibles */
  @prop({ default: 0 })
  falaiseTickets!: number;

  /** Expéditions Sommet disponibles (garantit épique ou légendaire) */
  @prop({ default: 0 })
  sommetTickets!: number;

  /** Packs Sentier achetés en boutique, non ouverts */
  @prop({ default: 0 })
  sentierPacks!: number;

  /** Packs Falaise achetés en boutique, non ouverts */
  @prop({ default: 0 })
  falaisePacks!: number;

  /** Packs Sommet achetés en boutique, non ouverts */
  @prop({ default: 0 })
  sommetPacks!: number;

  /** Fragments accumulés (convertis en expéditions tous les 20) */
  @prop({ default: 0 })
  fragments!: number;

  /** Total d'expéditions Sentier ouvertes (cumulatif, jamais décrémenté) */
  @prop({ default: 0 })
  sentierOpened!: number;

  /** Total d'expéditions Falaise ouvertes (cumulatif) */
  @prop({ default: 0 })
  falaiseOpened!: number;

  /** Total d'expéditions Sommet ouvertes (cumulatif) */
  @prop({ default: 0 })
  sommetOpened!: number;

  /** Reçus des ouvertures idempotentes (Activity) écrits atomiquement avec le débit du pack. */
  @prop({ type: () => [PackOpeningReceipt], _id: false, default: [] })
  packOpenings?: PackOpeningReceipt[];

  /** Reçus des expéditions idempotentes (Activity) écrits atomiquement avec le débit du ticket. */
  @prop({ type: () => [ExpeditionLaunchReceipt], _id: false, default: [] })
  expeditionLaunches?: ExpeditionLaunchReceipt[];

  /** Clés des cadeaux crédités, écrites dans la même mise à jour que les packs et expéditions offerts. */
  @prop({ type: () => [String], default: [] })
  giftReceipts?: string[];

  /** Stocks figés et remis à zéro par une conversion (bascule vers le TCG), un reçu par conversion. */
  @prop({ type: () => [StockConversionReceipt], _id: false, default: [] })
  stockConversions?: StockConversionReceipt[];
}

const UserMountainsModel = getModelForClass(UserMountains, {
  schemaOptions: {
    timestamps: true,
    collection: 'user_mountains'
  }
});

export type IUserMountains = UserMountains;
export type IUserMountainsDoc = DocumentType<UserMountains>;
export default UserMountainsModel;
