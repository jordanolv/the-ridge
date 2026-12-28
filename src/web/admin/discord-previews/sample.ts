import path from 'path';
import { buildDiscordPreviews } from '.';
import type { DiscordPreviewsView } from './discord-previews.types';

export const SAMPLE_NOW = new Date('2026-12-28T11:00:00Z');
export const SAMPLE_PATH = path.join(process.cwd(), 'activity', 'src', 'lib', 'discord-previews-sample.json');

/** Aperçu hors Discord de l'Activity : les pièces jointes y sont des bannières du dépôt, retrouvées par leur nom. */
export const buildSamplePreviews = (): Promise<DiscordPreviewsView> => buildDiscordPreviews((_id, file) => `sample:${file.name}`, SAMPLE_NOW);
