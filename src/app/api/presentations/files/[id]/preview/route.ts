import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiUser } from "@/lib/session";
import { errorResponse } from "@/lib/api";
import { normalizePreviewImage, PREVIEW_MAX_BYTES } from "@/lib/presPresentationResponse";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) return auth.error;
  try {
    const file = await prisma.presFile.findFirst({ where: { id, folder: { workspaceId: auth.user.workspaceId! } }, select: { id: true } });
    if (!file) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    const form = await req.formData().catch(() => null);
    const image = form?.get("file");
    if (!(image instanceof File) || !image.size || image.size > PREVIEW_MAX_BYTES) {
      return NextResponse.json({ error: "Sube una imagen de hasta 5 MB" }, { status: 400 });
    }
    let bytes: Buffer;
    try {
      bytes = await normalizePreviewImage(new Uint8Array(await image.arrayBuffer()));
    } catch {
      return NextResponse.json({ error: "Usa una imagen PNG, JPG o WebP válida" }, { status: 400 });
    }
    const updated = await prisma.presFile.update({ where: { id }, data: { previewImage: new Uint8Array(bytes), previewUpdatedAt: new Date() }, select: { previewUpdatedAt: true } });
    return NextResponse.json({ ok: true, ...updated });
  } catch (e) {
    return errorResponse(e);
  }
}
