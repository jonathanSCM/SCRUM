import { prisma } from "@/lib/prisma";
import { requireWorkspace } from "@/lib/session";
import { membersOf } from "@/lib/workspace";
import { parseLabels } from "@/lib/scrum/labels";
import { lastActivity, topPriority } from "@/lib/scrum/projectOrder";
import ProjectsView, { type ProjectCardData } from "./ProjectsView";

export const metadata = { title: "Proyectos" };

export default async function ProjectsPage() {
  const { workspaceId, session } = await requireWorkspace();
  const [projects, statuses, taskCounts, activity, me] = await Promise.all([
    prisma.project.findMany({
      where: { workspaceId, kind: "PROJECT" },
      orderBy: [{ rank: "asc" }, { name: "asc" }], // el orden que puso el equipo; los que nunca se ordenaron, por nombre
      include: { lead: { select: { name: true } }, sprints: { where: { state: "ACTIVE" }, select: { name: true, endDate: true }, take: 1 } },
    }),
    prisma.statusOption.findMany({ where: { workspaceId }, orderBy: { order: "asc" } }),
    prisma.task.groupBy({ by: ["projectId", "status", "priority"], where: { issueType: { not: "EPIC" }, project: { workspaceId, kind: "PROJECT" } }, _count: { _all: true } }),
    // Última actividad de cada proyecto: lo más nuevo de su historial (tickets, comentarios, adjuntos, sprints, notas…).
    prisma.historyEntry.groupBy({ by: ["projectId"], where: { project: { workspaceId, kind: "PROJECT" } }, _max: { changedAt: true } }),
    prisma.user.findUnique({ where: { id: session.user.id }, select: { projectsView: true } }),
  ]);
  const defaultView = me?.projectsView === "board" ? "board" : "table";

  const counts = new Map<string, { done: number; total: number }>();
  for (const row of taskCounts) {
    const c = counts.get(row.projectId) ?? { done: 0, total: 0 };
    c.total += row._count._all;
    if (row.status === "DONE") c.done += row._count._all;
    counts.set(row.projectId, c);
  }

  const lastChange = new Map(activity.map((a) => [a.projectId, a._max.changedAt]));

  const cards: ProjectCardData[] = projects.map((p) => ({
    id: p.id,
    key: p.key ?? "",
    name: p.name,
    statusId: p.statusId,
    color: p.color,
    lead: p.lead?.name ?? null,
    createdAt: p.createdAt.toISOString(),
    activityAt: lastActivity(p.createdAt, lastChange.get(p.id)).toISOString(),
    priority: topPriority(taskCounts.filter((t) => t.projectId === p.id)),
    activeSprint: p.sprints[0] ? { name: p.sprints[0].name, endDate: p.sprints[0].endDate?.toISOString() ?? null } : null,
    labels: parseLabels(p.labels),
    done: counts.get(p.id)?.done ?? 0,
    total: counts.get(p.id)?.total ?? 0,
  }));

  const people = (await membersOf(workspaceId)).map(({ id, name }) => ({ id, name }));
  return <ProjectsView projects={cards} people={people} statuses={statuses.map((s) => ({ id: s.id, name: s.name, color: s.color }))} defaultView={defaultView} />;
}
