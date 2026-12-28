import { summitSticker } from '../../../../../shared/visual-identity/marks';

export interface ImageSource {
  src: string;
  data: Buffer;
  cache?: 'auto' | 'none';
}

export const SUMMIT_SRC = 'brand:summit';

let images: ImageSource[] | null = null;

/**
 * Référencées par clé plutôt qu'embarquées dans l'arbre : le renderer garde leur version
 * décodée d'un rendu à l'autre.
 */
export function brandImages(): ImageSource[] {
  images ??= [{ src: SUMMIT_SRC, data: summitSticker() }];
  return images;
}
