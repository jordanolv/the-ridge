import type { PanelFile } from '../../shared/discord/panel-messages';

export interface RefugeProgramItem {
  emoji: string;
  title: string;
  detail: string | null;
  startsAt: Date;
  live: boolean;
}

/** Rendez-vous publics du jour (heure de Paris), sans rien qui dévoile une réponse ou un résultat. */
export type RefugeProgramSource = (guildId: string, now: Date) => Promise<RefugeProgramItem[]>;

export interface RefugeCampfireChannel {
  id: string;
  humans: number;
}

/** Salons vocaux publics occupés, du plus fréquenté au moins fréquenté. */
export interface RefugeCampfire {
  channels: RefugeCampfireChannel[];
}

/** Null quand le serveur n'est pas dans le cache du bot. */
export type RefugeCampfireSource = (guildId: string) => RefugeCampfire | null;

export type RefugeBannerSource = () => Promise<PanelFile | null>;

export interface RefugeScene {
  now: Date;
  bannerName: string | null;
  program: RefugeProgramItem[] | null;
  campfire: RefugeCampfire | null;
}
