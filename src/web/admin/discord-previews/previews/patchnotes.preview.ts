import { bannerFile } from '../../../../shared/discord/banners';
import { loadPatchnotes } from '../../../../shared/patchnotes/patchnotes.service';
import { buildPatchnoteContainers, packIntoMessages } from '../../../../features/admin/slash/patchnote';
import { defineDiscordPreview } from '../discord-preview';

export default defineDiscordPreview({
  id: 'patchnotes',
  label: 'Patchnote',
  location: 'Salon où la commande est lancée',
  trigger: '/patchnote, dernier patchnote publié',
  banner: 'patchnotes',
  build: async () => {
    const notes = await loadPatchnotes();
    const latest = notes[notes.length - 1];
    if (!latest) return [];
    const banner = bannerFile('patchnotes');
    return packIntoMessages(buildPatchnoteContainers(latest, banner)).map((components, index) => ({ components, files: index === 0 ? [banner] : [] }));
  },
});
