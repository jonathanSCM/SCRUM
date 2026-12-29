import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiUser } from "@/lib/session";
import { errorResponse } from "@/lib/api";
import { parseBody, readJson } from "@/lib/validation";
import { KIND_META, isKind } from "@/lib/scrum/notifPolicy";
import { markNoticesSeen, seenByNotice } from "@/lib/noticeSends";

// Bandeja de avisos de la propia persona.
export async function GET(req: Request) {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  const q = new URL(req.url).searchParams;
  const limit = Math.min(100, Math.max(1, Number(q.get("limit") ?? 40) || 40));
  try {
    const [rows, unread] = await Promise.all([
      prisma.notification.findMany({ where: { userId: auth.user.id, ...(q.get("unread") === "1" ? { readAt: null } : {}) }, orderBy: { createdAt: "desc" }, take: limit }),
      prisma.notification.count({ where: { userId: auth.user.id, readAt: null } }),
    ]);
    // La campana consulta cada minuto con limit=1 solo por el número: no necesita saber quién vio qué.
    const seen = limit > 1 ? await seenByNotice(auth.user.id, rows.map((r) => r.id)) : null;
    return NextResponse.json(
      {
        unread,
        items: rows.map((r) => ({ id: r.id, kind: r.kind, label: isKind(r.kind) ? KIND_META[r.kind].label : r.kind, title: r.title, body: r.body, url: r.url, count: r.count, priority: r.priority, createdAt: r.createdAt, readAt: r.readAt, seen: seen?.get(r.id) ?? null, pending: r.deliveredAt === null && r.readAt === null })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e) {
    return errorResponse(e);
  }
}

// Descarta avisos: se borran de la bandeja de la propia persona. A los demás no les cambia nada.
export async function DELETE(req: Request) {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  const parsed = parseBody(z.object({ ids: z.array(z.string().min(1).max(40)).min(1).max(200) }), await readJson(req));
  if ("error" in parsed) return parsed.error;
  try {
    await markNoticesSeen(auth.user.id, parsed.data.ids);
    const r = await prisma.notification.deleteMany({ where: { userId: auth.user.id, id: { in: parsed.data.ids } } });
    return NextResponse.json({ ok: true, deleted: r.count });
  } catch (e) {
    return errorResponse(e);
  }
}
