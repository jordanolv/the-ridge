import { DiscordAPIError, RESTJSONErrorCodes } from 'discord.js';
import { isMissingPermission } from '../../../../shared/discord/panel-messages';

export interface DeletableMessage {
  channelId: string;
  delete(): Promise<unknown>;
}

const isAlreadyGone = (error: unknown) => error instanceof DiscordAPIError && Number(error.code) === RESTJSONErrorCodes.UnknownMessage;

export class BingoMessageCleaner {
  private blocked = false;
  private warned = false;

  constructor(
    private readonly warnMissingPermission: (channelId: string) => void,
    private readonly onError: (error: unknown) => void = () => {},
  ) {}

  get deletes(): boolean {
    return !this.blocked;
  }

  /** Nouvelle partie : on retente la suppression, la permission a pu être rendue entre-temps. */
  newGame(): void {
    this.blocked = false;
  }

  async remove(message: DeletableMessage): Promise<boolean> {
    if (this.blocked) return false;
    try {
      await message.delete();
      this.warned = false;
      return true;
    } catch (error) {
      if (isAlreadyGone(error)) return true;
      if (isMissingPermission(error)) {
        this.blocked = true;
        if (!this.warned) {
          this.warned = true;
          this.warnMissingPermission(message.channelId);
        }
        return false;
      }
      this.onError(error);
      return false;
    }
  }
}
