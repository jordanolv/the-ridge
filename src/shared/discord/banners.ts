import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ComponentType, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder } from 'discord.js';
import { LogService } from '../logs/logs.service';
import type { PanelFile } from './panel-messages';

export const BANNER_DESCRIPTIONS = {
  refuge: 'Le Refuge : sommet enneigé et tracé d’ascension',
  patchnotes: 'Patchnotes : les nouveautés du bot',
  jeux: 'Les jeux du Refuge',
  champions: 'Les champions de la semaine',
  arene: 'Palmarès de l’Arène',
  bienvenue: 'Bienvenue sur The Ridge',
  reglement: 'Le règlement du serveur',
  roles: 'Les rôles du serveur',
  gaming: 'Le coin gaming',
  daily: 'Daily : ta récompense du jour au sommet',
  leaderboard: 'Classement du serveur : les membres en tête',
} as const;

export type BannerId = keyof typeof BANNER_DESCRIPTIONS;
export const BANNER_IDS = Object.keys(BANNER_DESCRIPTIONS) as BannerId[];

export const bannerPath = (id: BannerId) => path.join(process.cwd(), 'assets', 'banners', `${id}.jpg`);

/** Le nom porte l'empreinte de l'image : la remplacer change la signature des panneaux, qui sont alors réédités. */
export const bannerFileName = (id: BannerId, data: Buffer) => `${id}-${createHash('sha1').update(data).digest('hex').slice(0, 10)}.jpg`;

const loaded = new Map<BannerId, PanelFile>();

export function bannerFile(id: BannerId): PanelFile {
  let file = loaded.get(id);
  if (!file) {
    const data = readFileSync(bannerPath(id));
    file = { name: bannerFileName(id, data), data };
    loaded.set(id, file);
  }
  return file;
}

const unreadable = new Set<BannerId>();

const warnUnreadable = (id: BannerId) => (error: unknown) =>
  void LogService.warning(`Bannière « ${id} » illisible, message envoyé sans : ${(error as Error).message}`, { feature: 'discord', title: 'Bannières' }).catch(() => {});

/** Une bannière illisible ne bloque jamais le message : il part sans elle, et l'échec n'est signalé qu'une fois. */
export function optionalBanner(id: BannerId, onError: (error: unknown) => void = warnUnreadable(id)): PanelFile | null {
  if (unreadable.has(id)) return null;
  try {
    return bannerFile(id);
  } catch (error) {
    unreadable.add(id);
    onError(error);
    return null;
  }
}

export const bannerUrl = (file: PanelFile) => `attachment://${file.name}`;

export const bannerGallery = (id: BannerId, file: PanelFile) =>
  new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(bannerUrl(file)).setDescription(BANNER_DESCRIPTIONS[id]));

export const withBanner = (container: ContainerBuilder, id: BannerId, file: PanelFile | null): ContainerBuilder =>
  file ? container.addMediaGalleryComponents(bannerGallery(id, file)) : container;

export const discordFiles = (files: readonly PanelFile[]) => files.map(file => ({ attachment: file.data, name: file.name }));

type Component = { type: number; components?: Component[]; items?: { media?: { url?: string } }[] };

const attachmentUrls = (component: Component): string[] => [
  ...(component.items ?? []).map(item => item.media?.url ?? '').filter(url => url.startsWith('attachment://')),
  ...(component.components ?? []).flatMap(attachmentUrls),
];

/** Fichiers de bannière cités par des composants (`attachment://…`), à joindre au message qui les porte. */
export function referencedBannerFiles(containers: readonly ContainerBuilder[]): PanelFile[] {
  const urls = new Set(containers.flatMap(container => attachmentUrls(container.toJSON() as Component)));
  return BANNER_IDS.flatMap(id => {
    const file = loaded.get(id);
    return file && urls.has(bannerUrl(file)) ? [file] : [];
  });
}

const isBannerGallery = (component: Component) => component.type === ComponentType.MediaGallery && attachmentUrls(component).length > 0;

/** Même message sans ses bannières, quand le bot ne peut pas joindre de fichier dans le salon. */
export const withoutBanners = (containers: readonly ContainerBuilder[]): ContainerBuilder[] =>
  containers.map(container => {
    const json = container.toJSON();
    return new ContainerBuilder({ ...json, components: json.components.filter(component => !isBannerGallery(component as Component)) });
  });
