import type { Client } from 'discord.js';
import { mountainMark } from '../../../shared/visual-identity/marks';

export const shopLogo = (): Buffer => mountainMark('#FFFFFF');

export const shopThumbnail = (client: Client): string | null => client.user?.displayAvatarURL({ extension: 'png', size: 256 }) ?? null;
