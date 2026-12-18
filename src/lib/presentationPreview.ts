// Metadatos y enlaces compartidos por las páginas públicas y la API.
export function presentationUrl(host: string | null | undefined, folder: string, file: string, code?: string | null): string | null {
  const clean = host?.trim().replace(/\/+$/, "");
  if (!clean) return null;
  const origin = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
  const path = code ? `/s/${encodeURIComponent(code)}` : `/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`;
  return origin + path;
}

export function previewImageUrl(url: string, version?: Date | string | null): string {
  const stamp = version ? new Date(version).getTime() : 0;
  return `${url}?preview=image&v=${stamp}`;
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function withPresentationMetadata(html: string, meta: { title: string; description: string; url: string; image: string }): string {
  const tag = (kind: "property" | "name", key: string, value: string) => `<meta ${kind}="${key}" content="${escapeAttribute(value)}">`;
  const tags = [
    tag("property", "og:type", "website"), tag("property", "og:title", meta.title),
    tag("property", "og:description", meta.description), tag("property", "og:url", meta.url),
    tag("property", "og:image", meta.image), tag("property", "og:image:width", "1200"),
    tag("property", "og:image:height", "630"), tag("name", "twitter:card", "summary_large_image"),
    tag("name", "twitter:title", meta.title), tag("name", "twitter:description", meta.description),
    tag("name", "twitter:image", meta.image),
  ].join("\n");
  if (/<head\b[^>]*>/i.test(html)) return html.replace(/<head\b[^>]*>/i, (head) => `${head}\n${tags}\n`);
  if (/<html\b[^>]*>/i.test(html)) return html.replace(/<html\b[^>]*>/i, (root) => `${root}<head>${tags}</head>`);
  return `<head>${tags}</head>\n${html}`;
}
