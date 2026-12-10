import { prisma } from "@/lib/prisma";
import { PRES_HEADERS } from "@/lib/presentations";

const TEXT = { "Content-Type": "text/plain; charset=utf-8" };

// Sirve una presentación pública. Solo se llega aquí desde el subdominio (ver middleware).
export async function GET(_req: Request, { params }: { params: Promise<{ folder: string; file: string }> }) {
  const { folder, file } = await params;
  const row = await prisma.presFile.findFirst({
    where: { slug: file, folder: { slug: folder } },
    select: { data: true, active: true, folder: { select: { active: true } } },
  });
  if (!row) return new Response("No encontrado", { status: 404, headers: TEXT });
  if (!row.active || !row.folder.active) {
    const html = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Enlace desactivado</title><body style="font-family:system-ui,sans-serif;background:#fff;color:#1b1730;display:grid;place-items:center;min-height:100vh;margin:0;padding:16px"><div style="max-width:420px;text-align:center"><h1 style="font-size:1.4rem">Este enlace fue desactivado</h1><p style="color:#4a4663">Si lo necesitas, contacta al equipo que lo compartió.</p></div></body></html>`;
    return new Response(html, { status: 410, headers: { ...PRES_HEADERS, "Cache-Control": "no-store" } });
  }
  return new Response(new Uint8Array(row.data), { headers: PRES_HEADERS });
}
