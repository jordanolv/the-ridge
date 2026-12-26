import { GalleryHorizontalEnd } from 'lucide-react';
import { TcgIllustrationStudio } from '../tcg/illustrations/TcgIllustrationStudio';
import { TcgStyleEditor } from '../tcg/TcgStyleEditor';
import { TcgWorkshop } from '../tcg/TcgWorkshop';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'tcg',
  label: 'TCG',
  description: 'Atelier des séries et des cartes, générateur d’illustrations, overlays perso (PNG ou CSS) et bascule Peak Hunters → TCG.',
  icon: GalleryHorizontalEnd,
  order: 7,
  render: ({ session, navigate, page }) =>
    page === 'styles' ? (
      <TcgStyleEditor session={session} onBack={() => navigate('admin', { section: 'tcg' })} />
    ) : page === 'illustrations' ? (
      <TcgIllustrationStudio session={session} onBack={() => navigate('admin', { section: 'tcg' })} />
    ) : (
      <TcgWorkshop
        session={session}
        onOpenStyles={() => navigate('admin', { section: 'tcg', page: 'styles' })}
        onOpenIllustrations={() => navigate('admin', { section: 'tcg', page: 'illustrations' })}
      />
    ),
});
