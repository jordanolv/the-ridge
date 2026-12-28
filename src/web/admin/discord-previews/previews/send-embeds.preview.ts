import infos from '../../../../features/admin/data/infos.json';
import { sectionBanner, sectionMessage, separateImageMessage, type EmbedData } from '../../../../features/admin/slash/send-embeds';
import { getBranding } from '../../../../shared/config/branding';
import type { BannerId } from '../../../../shared/discord/banners';
import { defineDiscordPreview, type DiscordPreviewDraftMessage } from '../discord-preview';

const SECTIONS: { banner: BannerId; label: string }[] = [
  { banner: 'bienvenue', label: 'Bienvenue' },
  { banner: 'reglement', label: 'Règlement' },
  { banner: 'roles', label: 'Rôles' },
  { banner: 'gaming', label: 'Coin gaming' },
];

type Embeds = DiscordPreviewDraftMessage['embeds'];

function sectionMessages(section: EmbedData): DiscordPreviewDraftMessage[] {
  const banner = sectionBanner(section, true);
  const image = separateImageMessage(section, banner);
  const text = sectionMessage(section, getBranding().brandName);
  return [
    ...(image ? [{ embeds: image.embeds as Embeds, files: banner ? [banner] : [], componentsV2: false }] : []),
    { embeds: text.embeds as Embeds, components: text.components as DiscordPreviewDraftMessage['components'], componentsV2: false },
  ];
}

export const sendEmbedsPreviews = SECTIONS.map(({ banner, label }) =>
  defineDiscordPreview({
    id: banner,
    label: `/send-embeds · ${label}`,
    location: 'Salon où la commande est lancée',
    trigger: '/send-embeds (infos.json)',
    banner,
    build: async () => {
      const section = (infos.embeds as EmbedData[]).find(candidate => candidate.bannerId === banner);
      return section ? sectionMessages(section) : [];
    },
  }),
);
