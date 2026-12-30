import { prop, getModelForClass, DocumentType } from '@typegoose/typegoose';

export class BingoState {
  @prop()
  nextSpawnAt?: Date;

  @prop()
  activeChannelId?: string;

  @prop()
  activeMessageId?: string;

  @prop()
  activeThreadId?: string;

  /** Salon du tableau : le fil lui-même, sauf en mode historique où le tableau reste dans le salon parent. */
  @prop()
  activeBoardChannelId?: string;

  @prop()
  activeTarget?: number;

  @prop()
  activeLastGuesserId?: string;

  /** Posé avec le coup gagnant : ferme la partie pendant le versement des récompenses. */
  @prop()
  activeWinnerId?: string;

  /** Bail du versement d'une victoire : une seule reprise à la fois, les autres attendent son échéance. */
  @prop()
  activeSettleUntil?: Date;

  @prop({ type: () => [Number], default: [] })
  activeGuesses?: number[];

  @prop({ type: () => [String], default: [] })
  activeGuessers?: string[];

  @prop({ type: () => [Number], default: [] })
  activeBonusNumbers?: number[];

  @prop({ type: () => [Number], default: [] })
  activeBonusFound?: number[];

  /** joueur → fin de son temps de recharge, posée par un coup valide. */
  @prop({ type: () => Date, default: () => new Map() })
  activeCooldownUntil?: Map<string, Date>;

  /** Slowmode du salon avant la partie, remis à la fin ; absent pour une partie lancée avant le cooldown géré par le bot. */
  @prop()
  activeOriginalSlowmode?: number;

  @prop()
  activeStartedAt?: Date;

  /** Message d'annonce dans le channel général, supprimé en fin de partie */
  @prop()
  announceMessageId?: string;
}

const BingoStateModel = getModelForClass(BingoState, {
  schemaOptions: { collection: 'bingo_state', timestamps: true },
});

export type IBingoState = BingoState;
export type IBingoStateDoc = DocumentType<BingoState>;
export default BingoStateModel;
