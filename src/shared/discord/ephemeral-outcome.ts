import {
  ContainerBuilder,
  DiscordAPIError,
  MessageFlags,
  RESTJSONErrorCodes,
  TextDisplayBuilder,
  type ActionRowBuilder,
  type ButtonBuilder,
  type ButtonInteraction,
  type ModalSubmitInteraction,
} from 'discord.js';
import { LogService } from '../logs/logs.service';

export const GAME_OUTCOME_TTL_MS = 10_000;
export const QUIZ_OUTCOME_TTL_MS = 30_000;

export type OutcomeComponent = ContainerBuilder | ActionRowBuilder<ButtonBuilder>;

export interface OutcomePayload {
  components: OutcomeComponent[];
  flags: MessageFlags.IsComponentsV2;
}

export interface OutcomeCard {
  text: string;
  rows?: ActionRowBuilder<ButtonBuilder>[];
  accentColor?: number;
}

/**
 * Ce que l'issue d'une interaction de jeu demande à Discord. `ephemeralSourceId` n'est rempli que si le composant
 * cliqué vit sur un message éphémère : c'est le seul cas où ce message est remplacé, puis effacé.
 */
export interface OutcomePort {
  readonly ephemeralSourceId: string | null;
  readonly acknowledged: boolean;
  deferUpdate(): Promise<unknown>;
  deferReply(): Promise<unknown>;
  update(payload: OutcomePayload): Promise<unknown>;
  reply(payload: OutcomePayload): Promise<unknown>;
  editReply(payload: OutcomePayload): Promise<unknown>;
  deleteReply(): Promise<unknown>;
}

export interface OutcomeClock {
  now(): number;
  schedule(task: () => void, ms: number): () => void;
}

const realClock: OutcomeClock = {
  now: () => Date.now(),
  schedule: (task, ms) => {
    const timer = setTimeout(task, ms);
    timer.unref?.();
    return () => clearTimeout(timer);
  },
};

const GONE_CODES = new Set<number>([
  RESTJSONErrorCodes.UnknownMessage,
  RESTJSONErrorCodes.UnknownWebhook,
  RESTJSONErrorCodes.InvalidWebhookToken,
  RESTJSONErrorCodes.UnknownInteraction,
]);

const isAlreadyGone = (error: unknown) => error instanceof DiscordAPIError && GONE_CODES.has(Number(error.code));

const asPayload = (components: OutcomeComponent[]): OutcomePayload => ({ components, flags: MessageFlags.IsComponentsV2 });

function cardComponents(card: OutcomeCard, disappearsAt: number): OutcomeComponent[] {
  const container = new ContainerBuilder().addTextDisplayComponents(
    new TextDisplayBuilder().setContent(`${card.text}\n-# Ce message s’efface <t:${Math.ceil(disappearsAt / 1000)}:R>.`),
  );
  if (card.accentColor !== undefined) container.setAccentColor(card.accentColor);
  return [container, ...(card.rows ?? [])];
}

const CLAIM_HOLD_MS = 60_000;

interface Reservation {
  owner: InteractionOutcome;
  cancel: () => void;
}

/**
 * Deux clics sur la même question éphémère (double clic, réseau lent) se croisent : celui qui a gagné l'écriture en
 * base réserve le message et garde la main jusqu'à son effacement, les autres sont acquittés sans rien changer à
 * l'écran. Les rendus d'un même message passent l'un après l'autre : une requête partie avant la réservation ne peut
 * pas arriver chez Discord après la confirmation. Une réservation jamais suivie d'un rendu est rendue.
 */
export class OutcomeRegistry {
  private readonly reservations = new Map<string, Reservation>();
  private readonly renders = new Map<string, Promise<unknown>>();

  constructor(
    readonly clock: OutcomeClock = realClock,
    readonly onError: (error: unknown) => void = () => {},
  ) {}

  ownerOf(messageId: string): InteractionOutcome | null {
    return this.reservations.get(messageId)?.owner ?? null;
  }

  async inOrder<T>(messageId: string | null, task: () => Promise<T>): Promise<T> {
    if (!messageId) return task();
    const run = (this.renders.get(messageId) ?? Promise.resolve()).then(task);
    const tail = run.catch(() => {});
    this.renders.set(messageId, tail);
    try {
      return await run;
    } finally {
      if (this.renders.get(messageId) === tail) this.renders.delete(messageId);
    }
  }

  private hold(messageId: string, owner: InteractionOutcome, ms: number, onExpiry: () => void): void {
    this.reservations.get(messageId)?.cancel();
    const cancel = this.clock.schedule(() => {
      if (this.reservations.get(messageId)?.owner === owner) this.reservations.delete(messageId);
      onExpiry();
    }, ms);
    this.reservations.set(messageId, { owner, cancel });
  }

  take(messageId: string, owner: InteractionOutcome): void {
    if (this.ownerOf(messageId) === owner) return;
    this.hold(messageId, owner, CLAIM_HOLD_MS, () => {});
  }

  release(messageId: string, owner: InteractionOutcome): void {
    const reservation = this.reservations.get(messageId);
    if (reservation?.owner !== owner) return;
    reservation.cancel();
    this.reservations.delete(messageId);
  }

  expire(messageId: string | null, owner: InteractionOutcome, ttlMs: number, remove: () => Promise<unknown>): void {
    const run = () => {
      void remove().catch((error) => {
        if (!isAlreadyGone(error)) this.onError(error);
      });
    };
    if (!messageId) {
      this.clock.schedule(run, ttlMs);
      return;
    }
    if (this.ownerOf(messageId) !== owner) return;
    this.hold(messageId, owner, ttlMs, run);
  }
}

export class InteractionOutcome {
  constructor(
    private readonly port: OutcomePort,
    private readonly ttlMs: number,
    private readonly registry: OutcomeRegistry,
  ) {}

  private get sourceId(): string | null {
    return this.port.ephemeralSourceId;
  }

  async defer(): Promise<this> {
    if (!this.port.acknowledged) await (this.sourceId ? this.port.deferUpdate() : this.port.deferReply());
    return this;
  }

  /** À appeler dès que l'interaction a gagné l'écriture en base : un clic perdant ne peut plus écraser son écran. */
  claim(): void {
    if (this.sourceId) this.registry.take(this.sourceId, this);
  }

  private takenByAnother(): boolean {
    const owner = this.sourceId ? this.registry.ownerOf(this.sourceId) : null;
    return owner !== null && owner !== this;
  }

  private async render(payload: OutcomePayload): Promise<void> {
    if (this.port.acknowledged) await this.port.editReply(payload);
    else if (this.sourceId) await this.port.update(payload);
    else await this.port.reply(payload);
  }

  private async acknowledgeSilently(): Promise<void> {
    if (!this.port.acknowledged) await this.port.deferUpdate();
  }

  private renderUnlessTaken(payload: () => OutcomePayload): Promise<boolean> {
    return this.registry.inOrder(this.sourceId, async () => {
      if (this.takenByAnother()) {
        await this.acknowledgeSilently();
        return false;
      }
      await this.render(payload());
      return true;
    });
  }

  async keep(components: OutcomeComponent[]): Promise<void> {
    await this.renderUnlessTaken(() => asPayload(components));
  }

  /** Issue définitive : remplace la question éphémère (ou répond en éphémère), puis l'efface après le délai. */
  async finish(card: OutcomeCard): Promise<void> {
    if (this.takenByAnother()) return this.acknowledgeSilently();
    this.claim();
    let rendered: boolean;
    try {
      rendered = await this.renderUnlessTaken(() => asPayload(cardComponents(card, this.registry.clock.now() + this.ttlMs)));
    } catch (error) {
      if (this.sourceId) this.registry.release(this.sourceId, this);
      throw error;
    }
    if (rendered) this.registry.expire(this.sourceId, this, this.ttlMs, () => this.port.deleteReply());
  }
}

type GameInteraction = ButtonInteraction | ModalSubmitInteraction;

function ephemeralSourceOf(interaction: GameInteraction): string | null {
  const message = interaction.isButton() ? interaction.message : interaction.isFromMessage() ? interaction.message : null;
  return message?.flags.has(MessageFlags.Ephemeral) ? message.id : null;
}

export function discordOutcomePort(interaction: GameInteraction): OutcomePort {
  return {
    ephemeralSourceId: ephemeralSourceOf(interaction),
    get acknowledged() {
      return interaction.deferred || interaction.replied;
    },
    deferUpdate: () => interaction.deferUpdate(),
    deferReply: () => interaction.deferReply({ flags: MessageFlags.Ephemeral }),
    update: (payload) => {
      if (interaction.isButton() || interaction.isFromMessage()) return interaction.update(payload);
      return Promise.reject(new Error('aucun message à mettre à jour'));
    },
    reply: (payload) => interaction.reply({ ...payload, flags: payload.flags | MessageFlags.Ephemeral }),
    editReply: (payload) => interaction.editReply(payload),
    deleteReply: () => interaction.deleteReply(),
  };
}

const gameOutcomes = new OutcomeRegistry(realClock, (error) =>
  void LogService.warning(`Message éphémère de jeu non effacé : ${error instanceof Error ? error.message : String(error)}`, {
    feature: 'games-hub',
    title: '🕹️ Salon des jeux',
  }).catch(() => {}),
);

export function gameOutcome(interaction: GameInteraction, ttlMs: number): InteractionOutcome {
  return new InteractionOutcome(discordOutcomePort(interaction), ttlMs, gameOutcomes);
}
