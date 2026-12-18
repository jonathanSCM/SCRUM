import { NextResponse } from "next/server";
import { newShortCode } from "@/lib/presentations";
import { prisma } from "@/lib/prisma";
import { apiUser } from "@/lib/session";
import { errorResponse } from "@/lib/api";
import { slugify, uniqueSlug } from "@/lib/presentations";
import { presentationUrl, previewImageUrl } from "@/lib/presentationPreview";

// Carpetas de presentaciones del equipo, con sus archivos (sin el contenido: eso se sirve por link).
export async function GET() {
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) return auth.error;
  try {
    const folders = await prisma.presFolder.findMany({
      where: { workspaceId: auth.user.workspaceId! },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, slug: true, active: true, projectId: true, createdAt: true, files: { orderBy: { createdAt: "asc" }, select: { id: true, slug: true, shortCode: true, title: true, size: true, active: true, tags: true, createdAt: true, previewTitle: true, previewDescription: true, previewUpdatedAt: true } } },
    });
    // Presentaciones anteriores a los enlaces cortos: se les asigna uno al listar.
    for (const f of folders) for (const x of f.files) {
      if (!x.shortCode) {
        x.shortCode = newShortCode();
        await prisma.presFile.update({ where: { id: x.id }, data: { shortCode: x.shortCode } }).catch(() => null);
      }
    }
    return NextResponse.json({ folders: folders.map((f) => ({ ...f, createdAt: f.createdAt.toISOString(), files: f.files.map((x) => {
      const url = presentationUrl(process.env.PRESENTATIONS_HOST, f.slug, x.slug, x.shortCode);
      return { ...x, createdAt: x.createdAt.toISOString(), url, previewImageUrl: url ? previewImageUrl(url, x.previewUpdatedAt) : null };
    }) })) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

// Crear una carpeta (un proyecto, un cliente…). Su slug va en el link.
export async function POST(req: Request) {
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) return auth.error;
  try {
    const body = (await req.json().catch(() => null)) as { name?: unknown; projectId?: unknown } | null;
    const name = typeof body?.name === "string" ? body.name.trim().slice(0, 80) : "";
    if (!name) return NextResponse.json({ error: "Ponle un nombre a la carpeta" }, { status: 400 });
    const projectId = typeof body?.projectId === "string" ? body.projectId : null;
    if (projectId && !(await prisma.project.findFirst({ where: { id: projectId, workspaceId: auth.user.workspaceId!, kind: "PROJECT" }, select: { id: true } }))) {
      return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 400 });
    }
    const taken = new Set((await prisma.presFolder.findMany({ select: { slug: true } })).map((f) => f.slug));
    const slug = uniqueSlug(slugify(name, "carpeta"), taken);
    const folder = await prisma.presFolder.create({ data: { name, slug, workspaceId: auth.user.workspaceId!, projectId }, select: { id: true, name: true, slug: true, projectId: true } });
    return NextResponse.json({ folder }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
