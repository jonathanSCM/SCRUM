import "server-only";
import { prisma } from "@/lib/prisma";
import type { Viewer } from "@/lib/scrum/seen";
import { formatIssueKey } from "@/lib/scrum/issueKey";
import { markTaskOpened } from "@/lib/noticeSends";

// Quién abrió cada ticket y cuándo fue la última vez (SCP-84). Las reglas de qué se muestra están en scrum/seen.ts.

export async function markSeen(taskId: string, userId: string, now: Date = new Date()): Promise<void> {
  const again = await prisma.taskView.updateMany({ where: { taskId, userId }, data: { lastSeenAt: now } });
  if (again.count > 0) return;
  // upsert y no create: si la misma persona lo abre en dos pestañas a la vez, la segunda solo actualiza la hora.
  await prisma.taskView.upsert({ where: { taskId_userId: { taskId, userId } }, create: { taskId, userId, firstSeenAt: now, lastSeenAt: now }, update: { lastSeenAt: now } });
}

// Si ya abriste el ticket, sus avisos no quedan sin leer (igual que al abrir un chat) y quien los envió ve que lo abriste. Devuelve cuántos se marcaron.
export async function readTaskNotices(taskId: string, userId: string, now: Date = new Date()): Promise<number> {
  const task = await prisma.task.findUnique({ where: { id: taskId }, select: { number: true, projectId: true, project: { select: { key: true } } } });
  if (!task) return 0;
  const link = `/projects/${task.projectId}/board?issue=${formatIssueKey(task.project.key, task.number)}`;
  await markTaskOpened(userId, taskId, link, now);
  return (await prisma.notification.updateMany({ where: { userId, readAt: null, url: { endsWith: link } }, data: { readAt: now } })).count;
}

// Solo personas que siguen en el equipo; la visita más reciente primero.
export async function viewersOf(taskId: string, workspaceId: string): Promise<Viewer[]> {
  const rows = await prisma.taskView.findMany({
    where: { taskId, user: { memberships: { some: { workspaceId } } } },
    orderBy: { lastSeenAt: "desc" },
    select: { lastSeenAt: true, user: { select: { id: true, name: true } } },
  });
  return rows.map((r) => ({ id: r.user.id, name: r.user.name, lastSeenAt: r.lastSeenAt.toISOString() }));
}

// Desde cuándo se registran las visitas: lo anterior no se sabe, así que no se puede decir que "nadie lo vio".
export async function seenSince(): Promise<string | null> {
  const first = await prisma.taskView.findFirst({ orderBy: { firstSeenAt: "asc" }, select: { firstSeenAt: true } });
  return first?.firstSeenAt.toISOString() ?? null;
}
