import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiUser } from "@/lib/session";
import { errorResponse } from "@/lib/api";
import { parseBody, readJson } from "@/lib/validation";
import { markNoticesSeen } from "@/lib/noticeSends";

// Marca como leídos (todos o algunos) o, con unread, devuelve algunos a no leídos. Solo toca los avisos de la propia persona.
export async function POST(req: Request) {
  const auth = await apiUser();
  if ("error" in auth) return auth.error;
  const parsed = parseBody(z.object({ all: z.boolean().optional(), unread: z.boolean().optional(), ids: z.array(z.string().min(1).max(40)).max(200).optional() }), await readJson(req));
  if ("error" in parsed) return parsed.error;
  try {
    if (parsed.data.unread) {
      // Vuelve a contar en la campana, pero no se envía otra vez al teléfono.
      const back = await prisma.notification.updateMany({ where: { userId: auth.user.id, id: { in: parsed.data.ids ?? [] }, readAt: { not: null } }, data: { readAt: null } });
      return NextResponse.json({ ok: true, marked: back.count });
    }
    // Con "todos" no se sabe cuáles llegó a mirar: solo cuentan como vistos los que marcó uno por uno o por grupo.
    if (!parsed.data.all) await markNoticesSeen(auth.user.id, parsed.data.ids ?? []);
    const where = parsed.data.all ? { userId: auth.user.id, readAt: null } : { userId: auth.user.id, id: { in: parsed.data.ids ?? [] }, readAt: null };
    const r = await prisma.notification.updateMany({ where, data: { readAt: new Date() } });
    return NextResponse.json({ ok: true, marked: r.count });
  } catch (e) {
    return errorResponse(e);
  }
}
