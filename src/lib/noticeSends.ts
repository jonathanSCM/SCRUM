import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { seenInfo, type Receipt, type SeenInfo } from "@/lib/scrum/noticeSeen";

// Quién provocó cada aviso y quién lo vio. Un envío (NoticeSend) reúne las copias que recibió cada persona; su acuse
// (NoticeReceipt) sigue ahí aunque la persona descarte el aviso. Las reglas de qué se muestra están en scrum/noticeSeen.ts.

// Quién provocó el aviso. Los que manda el sistema por su cuenta (recordatorios) no llevan remitente y no se registran.
export type NoticeFrom = {
  id: string;
  sendId?: string; // el mismo en varias llamadas: para quien lo envía es un solo aviso
  title?: string; // cómo se lee en Enviados, cuando el título del aviso le habla a quien lo recibe
  body?: string;
  taskIds?: string[]; // tickets de un aviso en lote, que enlaza al tablero y no a un ticket
};

export const newSendId = () => randomUUID();

type Copy = { userId: string; notificationId: string };

// NUNCA lanza: que falle el registro no puede impedir que el aviso llegue.
export async function recordSend(from: NoticeFrom, notice: { title: string; body?: string; url?: string; workspaceId?: string | null }, copies: Copy[], now: Date): Promise<void> {
  try {
    const others = copies.filter((c) => c.userId !== from.id);
    if (others.length === 0) return;
    const id = from.sendId ?? newSendId();
    await prisma.noticeSend.upsert({
      where: { id },
      create: {
        id,
        senderId: from.id,
        title: (from.title ?? notice.title).slice(0, 200),
        body: (from.body ?? notice.body ?? "").slice(0, 600),
        url: notice.url ?? null,
        taskIds: (from.taskIds ?? []).join(" "),
        workspaceId: notice.workspaceId ?? null,
        createdAt: now,
      },
      update: {},
    });
    for (const { userId, notificationId } of others) {
      await prisma.noticeReceipt.upsert({ where: { sendId_userId: { sendId: id, userId } }, create: { sendId: id, userId, notificationId }, update: { notificationId } });
    }
  } catch (err) {
    console.error("[avisos] no se pudo registrar quién lo recibió:", err);
  }
}

// Avisos que le salieron en pantalla a la persona (campana o bandeja). Devuelve cuántos eran nuevos.
export async function markNoticesSeen(userId: string, notificationIds: string[], now: Date = new Date()): Promise<number> {
  if (notificationIds.length === 0) return 0;
  return (await prisma.noticeReceipt.updateMany({ where: { userId, seenAt: null, notificationId: { in: notificationIds } }, data: { seenAt: now } })).count;
}

// La persona abrió el ticket, por el aviso o por su cuenta. De un aviso con varios tickets solo se sabe que ya se enteró.
export async function markTaskOpened(userId: string, taskId: string, link: string, now: Date = new Date()): Promise<void> {
  const own = { userId, send: { url: { endsWith: link } } };
  await prisma.noticeReceipt.updateMany({ where: { ...own, openedAt: null }, data: { openedAt: now } });
  await prisma.noticeReceipt.updateMany({ where: { userId, seenAt: null, OR: [{ send: own.send }, { send: { taskIds: { contains: taskId } } }] }, data: { seenAt: now } });
}

const receiptSelect = { seenAt: true, openedAt: true, user: { select: { id: true, name: true } } } as const;
const toReceipt = (r: { seenAt: Date | null; openedAt: Date | null; user: { id: string; name: string } }): Receipt => ({ id: r.user.id, name: r.user.name, seenAt: r.seenAt?.toISOString() ?? null, openedAt: r.openedAt?.toISOString() ?? null });

// Para cada aviso de la bandeja de la persona, quiénes de los que lo recibieron ya lo vieron.
export async function seenByNotice(userId: string, notificationIds: string[]): Promise<Map<string, SeenInfo>> {
  const out = new Map<string, SeenInfo>();
  if (notificationIds.length === 0) return out;
  const rows = await prisma.noticeReceipt.findMany({
    where: { userId, notificationId: { in: notificationIds } },
    orderBy: { send: { createdAt: "asc" } }, // el envío más nuevo queda al final y es el que cuenta
    select: { notificationId: true, seenAt: true, send: { select: { receipts: { select: receiptSelect } } } },
  });
  for (const r of rows) {
    const before = out.get(r.notificationId!);
    const info = seenInfo(r.send.receipts.map(toReceipt), userId);
    // Si a la copia le queda algún envío sin ver, todavía hay que marcarla.
    out.set(r.notificationId!, { ...info, mine: info.mine && (before?.mine ?? true) });
  }
  return out;
}

export type SentNotice = { id: string; title: string; body: string; url: string | null; createdAt: string; receipts: Receipt[] };

export async function sentNotices(senderId: string, limit: number): Promise<SentNotice[]> {
  const rows = await prisma.noticeSend.findMany({ where: { senderId, receipts: { some: {} } }, orderBy: { createdAt: "desc" }, take: limit, select: { id: true, title: true, body: true, url: true, createdAt: true, receipts: { select: receiptSelect } } });
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString(), receipts: r.receipts.map(toReceipt) }));
}
