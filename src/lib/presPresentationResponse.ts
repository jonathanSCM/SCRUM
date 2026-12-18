import sharp from "sharp";
import { presResponse } from "@/lib/presServe";
import { presentationUrl, previewImageUrl, withPresentationMetadata } from "@/lib/presentationPreview";

type PublicPresentation = {
  data: Uint8Array; active: boolean; title: string; slug: string; shortCode: string | null;
  previewTitle: string | null; previewDescription: string | null; previewImage: Uint8Array | null;
  previewUpdatedAt: Date | null; folder: { active: boolean; slug: string };
};

export const PREVIEW_MAX_BYTES = 5 * 1024 * 1024;

export async function normalizePreviewImage(bytes: Uint8Array): Promise<Buffer> {
  const image = sharp(bytes, { limitInputPixels: 40_000_000 });
  const meta = await image.metadata();
  if (!meta.format || !["png", "jpeg", "webp"].includes(meta.format)) throw new Error("Usa una imagen PNG, JPG o WebP");
  return image.resize(1200, 630, { fit: "cover" }).png().toBuffer();
}

let defaultImage: Promise<Buffer> | undefined;
function defaultPreviewImage() {
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#17142b"/><rect x="72" y="80" width="72" height="8" rx="4" fill="#e0825b"/><text x="72" y="320" font-family="sans-serif" font-size="112" font-weight="bold" fill="#ffffff">SCRUM</text><text x="76" y="395" font-family="sans-serif" font-size="34" fill="#c7c3df">Presentaciones</text></svg>`);
  return defaultImage ??= sharp(svg).png().toBuffer();
}

export async function publicPresentationResponse(req: Request, row: PublicPresentation | null): Promise<Response> {
  if (!row || !row.active || !row.folder.active) return presResponse(row);
  const url = presentationUrl(process.env.PRESENTATIONS_HOST, row.folder.slug, row.slug, row.shortCode);
  const preview = new URL(req.url).searchParams.get("preview");
  if (preview === "image" || preview === "default") {
    const image = preview === "default" ? await defaultPreviewImage() : row.previewImage ?? await defaultPreviewImage();
    return new Response(new Uint8Array(image), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=300" } });
  }
  if (!url) return presResponse(row);
  const html = withPresentationMetadata(new TextDecoder().decode(row.data), {
    title: row.previewTitle || row.title,
    description: row.previewDescription || `Presentación: ${row.title}`,
    url, image: previewImageUrl(url, row.previewUpdatedAt),
  });
  const response = presResponse({ ...row, data: new TextEncoder().encode(html) });
  response.headers.set("Cache-Control", "no-cache");
  return response;
}

export const publicPresentationSelect = {
  data: true, active: true, title: true, slug: true, shortCode: true,
  previewTitle: true, previewDescription: true, previewImage: true, previewUpdatedAt: true,
  folder: { select: { active: true, slug: true } },
} as const;
