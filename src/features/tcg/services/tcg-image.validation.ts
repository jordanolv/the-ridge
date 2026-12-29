import { sniffImageType } from '../../../shared/images/image-probe';
import { TCG_IMAGE_MAX_BYTES, type TcgImageType } from '../tcg.types';

export { sniffImageType };

export type TcgImageCheck =
  | { ok: true; contentType: TcgImageType }
  | { ok: false; status: 400 | 413 | 415; error: string };

/** Le type est lu dans les octets, jamais dans l'en-tête ou le nom du fichier : un SVG ou du HTML déguisé reste refusé. */
export function checkTcgImage(data: Buffer | null | undefined): TcgImageCheck {
  if (!data || data.length === 0) return { ok: false, status: 400, error: 'Fichier vide' };
  if (data.length > TCG_IMAGE_MAX_BYTES) return { ok: false, status: 413, error: 'Image trop lourde (2 Mo maximum)' };
  const contentType = sniffImageType(data);
  if (!contentType) return { ok: false, status: 415, error: 'Format refusé : PNG, JPEG ou WebP uniquement' };
  return { ok: true, contentType };
}
