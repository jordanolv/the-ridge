let support: boolean | null = null;

export function supportsWebGL(): boolean {
  if (support !== null) return support;
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    support = Boolean(context);
    context?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    support = false;
  }
  return support;
}
