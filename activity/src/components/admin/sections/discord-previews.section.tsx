import { MessagesSquare } from 'lucide-react';
import { DiscordPreviewsSection } from '../discord-previews/DiscordPreviewsSection';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'discord-previews',
  label: 'Aperçus Discord',
  description: 'Les messages du bot tels qu’ils s’affichent dans Discord, bannières comprises, sur bureau et mobile. Rien n’est publié.',
  icon: MessagesSquare,
  order: 9.5,
  render: ({ session }) => <DiscordPreviewsSection session={session} />,
});
