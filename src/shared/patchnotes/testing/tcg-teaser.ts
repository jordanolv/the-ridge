import type { Patchnote } from '../patchnotes.service';

/** Seul passage validé qui annonce le Ridge TCG avant son ouverture : le reste des patchnotes n'en parle jamais. */
export const TCG_TEASER_TITLE = '🃏 Ridge TCG — Bientôt disponible';

export const withoutTcgTeaser = (notes: readonly Patchnote[]): Patchnote[] =>
  notes.map(note => ({
    ...note,
    sections: note.sections.map(section => ({ ...section, blocks: section.blocks.filter(block => block.title !== TCG_TEASER_TITLE) })),
  }));
