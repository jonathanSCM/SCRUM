import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiUser } from "@/lib/session";
import { errorResponse } from "@/lib/api";
import { normalizePreviewImage, PREVIEW_MAX_BYTES } from "@/lib/presPresentationResponse";
import { attachmentForPresentation, wantsAttachment } from "@/lib/presAttachment";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) return auth.error;
  try {
    const file = await prisma.presFile.findFirst({ where: { id, folder: { workspaceId: auth.user.workspaceId! } }, select: { id: true } });
    if (!file) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    let raw: Uint8Array;
    if (wantsAttachment(req)) {
      const body = await req.json().catch(() => null);
      const att = await attachmentForPresentation(body?.attachmentId, auth.user.workspaceId!);
      if ("error" in att) return NextResponse.json({ error: att.error }, { status: att.status });
      raw = att.bytes;
    } else {
      const form = await req.formData().catch(() => null);
      const image = form?.get("file");
      if (!(image instanceof File)) return NextResponse.json({ error: "Sube una imagen de hasta 5 MB" }, { status: 400 });
      raw = new Uint8Array(await image.arrayBuffer());
    }
    if (!raw.byteLength || raw.byteLength > PREVIEW_MAX_BYTES) {
      return NextResponse.json({ error: "Sube una imagen de hasta 5 MB" }, { status: 400 });
    }
    let bytes: Buffer;
    try {
      bytes = await normalizePreviewImage(raw);
    } catch {
      return NextResponse.json({ error: "Usa una imagen PNG, JPG o WebP válida" }, { status: 400 });
    }
    const updated = await prisma.presFile.update({ where: { id }, data: { previewImage: new Uint8Array(bytes), previewUpdatedAt: new Date(), previewManual: true }, select: { previewUpdatedAt: true } });
    return NextResponse.json({ ok: true, ...updated });
  } catch (e) {
    return errorResponse(e);
  }
}
