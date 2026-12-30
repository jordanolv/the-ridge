import { prop } from '@typegoose/typegoose';

class ArcadeGameStats {
  @prop({ default: 0 })
  totalGames!: number;

  /** Parties déjà comptées par `incrementTotalGamesOnce` (les plus récentes). */
  @prop({ type: () => [String], default: undefined })
  receipts?: string[];
}

class GameConfig {
  @prop({ default: true })
  enabled!: boolean;

  @prop({ type: () => ArcadeGameStats, default: () => ({ totalGames: 0 }) })
  stats!: ArcadeGameStats;
}

class BingoGameConfig extends GameConfig {
  @prop()
  cooldownSeconds?: number;
}

export class ArcadeConfig {
  @prop({ type: () => GameConfig, default: () => ({ enabled: true, stats: { totalGames: 0 } }) })
  shifumi!: GameConfig;

  @prop({ type: () => GameConfig, default: () => ({ enabled: true, stats: { totalGames: 0 } }) })
  puissance4!: GameConfig;

  @prop({ type: () => GameConfig, default: () => ({ enabled: true, stats: { totalGames: 0 } }) })
  morpion!: GameConfig;

  @prop({ type: () => GameConfig, default: () => ({ enabled: true, stats: { totalGames: 0 } }) })
  battle!: GameConfig;

  @prop({ type: () => BingoGameConfig, default: () => ({ enabled: true, stats: { totalGames: 0 } }) })
  bingo!: BingoGameConfig;

  @prop({ type: () => GameConfig, default: () => ({ enabled: true, stats: { totalGames: 0 } }) })
  justePrix!: GameConfig;

  @prop({ type: () => GameConfig, default: () => ({ enabled: true, stats: { totalGames: 0 } }) })
  avalanche!: GameConfig;

  @prop({ type: () => GameConfig, default: () => ({ enabled: true, stats: { totalGames: 0 } }) })
  enigme!: GameConfig;
}
