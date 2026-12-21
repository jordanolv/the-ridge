export const STOCK_FIELDS = ['sentierPacks', 'falaisePacks', 'sommetPacks', 'sentierTickets', 'falaiseTickets', 'sommetTickets', 'fragments'] as const;
export type StockField = (typeof STOCK_FIELDS)[number];
export type StockCounts = Record<StockField, number>;

export interface StockConversion extends StockCounts {
  receipt: string;
  mountains: number;
  convertedAt: Date;
}

export type StoredCounts = Partial<Record<StockField, number | null>>;

export type StoredStocks = StoredCounts & {
  unlockedMountains?: unknown[] | null;
  stockConversions?: StockConversion[] | null;
};

export interface StockConversionDeps {
  find(userId: string): Promise<StoredStocks | null>;
  /** N'écrit que si les stocks sont toujours ceux lus et que le reçu est absent : un pack ouvert entre-temps fait rejouer. */
  compareAndDrain(userId: string, stored: StoredCounts, conversion: StockConversion): Promise<boolean>;
}

const countsOf = (doc: StoredStocks): StockCounts =>
  Object.fromEntries(STOCK_FIELDS.map(field => [field, Math.max(0, Math.floor(doc[field] ?? 0))])) as StockCounts;

export async function convertStocksOnceWith(
  deps: StockConversionDeps,
  userId: string,
  receipt: string,
  now: Date,
  attempts = 5,
): Promise<StockConversion | null> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const doc = await deps.find(userId);
    if (!doc) return null;
    const frozen = doc.stockConversions?.find(conversion => conversion.receipt === receipt);
    if (frozen) return frozen;
    const stored = Object.fromEntries(STOCK_FIELDS.map(field => [field, doc[field] ?? null])) as StoredCounts;
    const conversion: StockConversion = { ...countsOf(doc), receipt, mountains: doc.unlockedMountains?.length ?? 0, convertedAt: now };
    if (await deps.compareAndDrain(userId, stored, conversion)) return conversion;
  }
  throw new Error('stocks Peak Hunters modifiés pendant la conversion, réessayer');
}
