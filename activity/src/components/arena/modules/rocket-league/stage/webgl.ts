interface WebGLProbe {
  supported: boolean;
  renderer: string | null;
}

let probe: WebGLProbe | null = null;

function probeWebGL(): WebGLProbe {
  if (probe) return probe;
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    const debug = context?.getExtension('WEBGL_debug_renderer_info');
    const renderer = context && debug ? String(context.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : null;
    probe = { supported: Boolean(context), renderer };
    context?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    probe = { supported: false, renderer: null };
  }
  return probe;
}

export function supportsWebGL(): boolean {
  return probeWebGL().supported;
}

export function webglRendererName(): string | null {
  return probeWebGL().renderer;
}
