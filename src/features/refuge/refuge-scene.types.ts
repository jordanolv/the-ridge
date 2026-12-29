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

export type RefugeBannerSource = () => Promise<PanelFile | null>;

export interface RefugeScene {
  now: Date;
  bannerName: string | null;
  program: RefugeProgramItem[] | null;
}
