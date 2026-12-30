export type PhotoDecodeFailure = 'undecodable' | 'crashed' | 'timeout' | 'killed' | 'no-reply' | 'unavailable';

/** Ce que le journal garde d'un dépôt : format, taille, dimensions et durées. Ni membre, ni nom de fichier, ni métadonnée. */
export interface PhotoDiagnostic {
  outcome: 'refused' | 'failed' | 'slow';
  cause: 'too-heavy' | 'format' | 'header' | 'too-large' | 'too-small' | 'slow' | PhotoDecodeFailure;
  format: string;
  bytes: number;
  width?: number;
  height?: number;
  orientation?: number;
  waitedMs?: number;
  durationMs?: number;
  rssMb?: number;
  detail?: string;
  structure?: string;
}

const CAUSES: Record<PhotoDiagnostic['cause'], string> = {
  'too-heavy': 'Photo trop lourde',
  format: 'Format non pris en charge',
  header: 'En-tête illisible',
  'too-large': 'Photo trop grande',
  'too-small': 'Photo trop petite',
  slow: 'Décodage lent',
  undecodable: 'Photo rejetée par le décodeur',
  crashed: 'Décodeur planté sur la photo',
  timeout: 'Délai du décodeur dépassé',
  killed: 'Décodeur tué par le système (mémoire ?)',
  'no-reply': 'Décodeur sorti sans réponse',
  unavailable: 'Décodeur impossible à lancer',
};

const megabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;

export function describePhotoDiagnostic(diagnostic: PhotoDiagnostic): string {
  const parts = [diagnostic.format, megabytes(diagnostic.bytes)];
  if (diagnostic.width && diagnostic.height) parts.push(`${diagnostic.width}×${diagnostic.height}`);
  if (diagnostic.orientation && diagnostic.orientation !== 1) parts.push(`orientation ${diagnostic.orientation}`);
  if (diagnostic.durationMs !== undefined) parts.push(`${diagnostic.durationMs} ms`);
  if (diagnostic.waitedMs) parts.push(`${diagnostic.waitedMs} ms d’attente`);
  if (diagnostic.rssMb) parts.push(`${diagnostic.rssMb} Mo de mémoire`);
  if (diagnostic.detail) parts.push(diagnostic.detail);
  if (diagnostic.structure) parts.push(`structure ${diagnostic.structure}`);
  return `${CAUSES[diagnostic.cause]} : ${parts.join(', ')}`;
}
