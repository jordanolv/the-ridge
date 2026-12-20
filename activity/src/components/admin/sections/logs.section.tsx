import { ScrollText } from 'lucide-react';
import { LogsSection } from '../logs/LogsSection';
import { defineAdminSection } from '../section';

export default defineAdminSection({
  id: 'logs',
  label: 'Logs',
  description: 'Journal complet filtrable par niveau, feature, type et texte.',
  icon: ScrollText,
  order: 10,
  render: ({ session }) => <LogsSection session={session} />,
});
