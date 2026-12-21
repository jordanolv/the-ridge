import { GalleryHorizontalEnd } from 'lucide-react';
import { TcgWorkshop } from '../tcg/TcgWorkshop';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'tcg',
  label: 'TCG',
  description: 'Atelier des séries et des cartes, overlays perso et bascule Peak Hunters → TCG.',
  icon: GalleryHorizontalEnd,
  order: 7,
  render: ({ session }) => <TcgWorkshop session={session} />,
});
