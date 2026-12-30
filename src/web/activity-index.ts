const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, char => HTML_ESCAPES[char]);

/** L'écran de chargement s'affiche avant la config d'instance : le nom de marque doit déjà être dans la page. */
export function brandActivityIndex(html: string, brandName: string): string {
  const name = escapeHtml(brandName);
  return html.replace(/<title>[^<]*<\/title>/, () => `<title>${name}</title>\n    <meta name="activity-brand" content="${name}" />`);
}
