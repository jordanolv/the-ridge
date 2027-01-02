import path from 'node:path';

export interface AnnouncementTemplate {
  id: string;
  label: string;
  title: string;
  body: string;
  buttonId: string | null;
  bannerFile: string | null;
}

export interface TemplateContext {
  ownerId?: string;
}

const validator = (ownerId?: string) => (ownerId ? `<@${ownerId}>` : 'le propriétaire du bot');

export function announcementTemplates({ ownerId }: TemplateContext = {}): readonly AnnouncementTemplate[] {
  return [
    {
      id: 'expedition',
      label: 'Expédition',
      title: '🏔️ Peak Hunters s’arrête, place au Ridge TCG',
      body: [
        'Les montagnes se prêtaient mal aux nouveautés et aux éditions saisonnières. Le **Ridge TCG** arrive bientôt : des cartes à collectionner à l’image du serveur et de ses membres.',
        'Tes montagnes restent dans ta collection, tes anciens packs et tickets sont conservés.',
        '**Partir en expédition** ci-dessous : Sentier, Falaise ou Sommet. Au retour, une montagne pour ta collection, des fragments TCG et parfois un booster, gardés pour l’ouverture du TCG.',
      ].join('\n'),
      buttonId: 'expedition',
      bannerFile: 'expedition.jpg',
    },
    {
      id: 'photos-tcg',
      label: 'Photos TCG',
      title: '📸 Ta carte Ridge TCG a besoin de ta photo',
      body: [
        'Pour avoir ta carte dans la première série, dépose 2 à 3 portraits (toi seul, visage net, sans filtre) dans **Mon profil → Mes photos**.',
        `C’est privé : seuls toi et ${validator(ownerId)} les voyez. Déjà envoyé ? Vérifie que ton statut n’affiche pas « Ajoute au moins 2 photos » ou « Refusées ».`,
      ].join('\n'),
      buttonId: 'photos',
      bannerFile: 'photos-tcg.jpg',
    },
    {
      id: 'ascension',
      label: 'Ascension',
      title: '🧗 Ascension : à qui le record ?',
      body: [
        'Escalade chronométrée dans l’Activity, trois voies du Mélèze à la Dent du Givre. Une touche par prise, au clavier ou au doigt sur mobile.',
        'Une glissade coûte du temps, les combos en font gagner. Records perso et du serveur annoncés.',
      ].join('\n'),
      buttonId: 'ascension',
      bannerFile: 'ascension.jpg',
    },
    { id: 'libre', label: 'Message libre', title: '', body: '', buttonId: null, bannerFile: null },
  ];
}

export const ANNOUNCEMENT_BATCH_ID = 'les-3';
export const ANNOUNCEMENT_BATCH_TEMPLATE_IDS = ['expedition', 'photos-tcg', 'ascension'] as const;

export const ANNOUNCEMENT_TEMPLATE_CHOICES = [
  { name: 'Les 3 annonces (Expédition, Photos TCG, Ascension)', value: ANNOUNCEMENT_BATCH_ID },
  ...announcementTemplates().map(({ id, label }) => ({ name: label, value: id })),
];

export const announcementBatchTemplates = (context: TemplateContext = {}) =>
  ANNOUNCEMENT_BATCH_TEMPLATE_IDS.map(id => announcementTemplate(id, context)!);

export const announcementTemplate = (id: string, context: TemplateContext = {}) => announcementTemplates(context).find(template => template.id === id) ?? null;

export const announcementBannerPath = (file: string) => path.join(process.cwd(), 'assets', 'announcements', file);
