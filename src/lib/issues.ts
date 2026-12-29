import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logHistory } from "@/lib/history";
import { DISCORD_COLOR } from "@/lib/discord";
import { notifyProject } from "@/lib/notify";
import { notifyUsers } from "@/lib/notifications";
import { newSendId } from "@/lib/noticeSends";
import { getBaseUrl } from "@/lib/baseUrl";
import { formatIssueKey, parseIssueKey } from "@/lib/scrum/issueKey";
import { parseStringList } from "@/lib/scrum/ready";
import { canHaveParent, parseChecklist, type ChecklistItem } from "@/lib/scrum/checklist";
import { movementRecipients } from "@/lib/scrum/movement";
import { parseLabels } from "@/lib/scrum/labels";
import { validateLeaveActiveSprint } from "@/lib/scrum/sprintLifecycle";
import { needsRebalance, rankBetween, rebalance, RANK_STEP } from "@/lib/scrum/rank";
import {
  ISSUE_TYPE_META,
  PRIORITY_META,
  STATUS_META,
  type IssueStatus,
  type IssueType,
  type Priority,
} from "@/lib/scrum/constants";

// Lógica de tickets compartida por la API (crear, editar, mover, borrar). Las
// rutas solo validan la entrada y llaman acá; así el historial, el estado
// "hecho" y las notificaciones se comportan igual venga de donde venga el cambio.

export const issueInclude = {
  assignee: { select: { id: true, name: true } },
  reporter: { select: { id: true, name: true } },
  epic: { select: { id: true, number: true, title: true, epicColor: true } },
  parent: { select: { id: true, number: true, title: true } },
  _count: { select: { comments: true, attachments: true } },
} satisfies Prisma.TaskInclude;

export type IssueWithRefs = Prisma.TaskGetPayload<{ include: typeof issueInclude }>;

export type Actor = { id: string; name: string; role?: "LEAD" | "MEMBER" };

export type IssuePatch = {
  title?: string;
  description?: string;
  issueType?: IssueType;
  status?: IssueStatus;
  priority?: Priority;
  storyPoints?: number | null;
  labels?: string[];
  readyDone?: string[];
  readyExtra?: string[];
  readyOff?: string[];
  checklist?: ChecklistItem[];
  parentId?: string | null;
  assigneeUserId?: string | null;
  sprintId?: string | null;
  epicId?: string | null;
  epicColor?: string | null;
  dueDate?: string | null;
  rank?: number;
};

export class IssueError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const EPIC_COLORS = ["#8b5cf6", "#14b88a", "#3b82f6", "#f59e0b", "#ef4444", "#a78bfa"];

async function validateRefs(
  projectId: string,
  refs: { sprintId?: string | null; epicId?: string | null; parentId?: string | null; assigneeUserId?: string | null; issueType?: IssueType },
  selfId?: string
) {
  if (refs.sprintId) {
    if (refs.issueType === "EPIC") throw new IssueError("Las épicas no van dentro de un sprint");
    const sprint = await prisma.sprint.findUnique({ where: { id: refs.sprintId }, select: { projectId: true, state: true } });
    if (!sprint || sprint.projectId !== projectId) throw new IssueError("Ese sprint no pertenece al proyecto");
    if (sprint.state === "COMPLETED") throw new IssueError("No se pueden agregar tickets a un sprint completado");
  }
  if (refs.epicId) {
    if (refs.issueType === "EPIC") throw new IssueError("Una épica no puede pertenecer a otra épica");
    if (refs.epicId === selfId) throw new IssueError("Un ticket no puede ser su propia épica");
    const epic = await prisma.task.findUnique({ where: { id: refs.epicId }, select: { projectId: true, issueType: true } });
    if (!epic || epic.projectId !== projectId || epic.issueType !== "EPIC") throw new IssueError("Esa épica no existe en el proyecto");
  }
  if (refs.parentId) {
    if (!refs.issueType || !canHaveParent(refs.issueType)) throw new IssueError("Solo las tareas y los bugs pueden colgar de una historia");
    if (refs.parentId === selfId) throw new IssueError("Un ticket no puede ser su propia historia");
    const parent = await prisma.task.findUnique({ where: { id: refs.parentId }, select: { projectId: true, issueType: true } });
    if (!parent || parent.projectId !== projectId || parent.issueType !== "STORY") throw new IssueError("Esa historia no existe en el proyecto");
  }
  if (refs.assigneeUserId) {
    // El responsable tiene que ser miembro del equipo del proyecto (no cualquier cuenta del sistema).
    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { workspaceId: true, isPrivate: true, ownerId: true, members: { select: { userId: true } } } });
    const member = project?.workspaceId ? await prisma.membership.findUnique({ where: { userId_workspaceId: { userId: refs.assigneeUserId, workspaceId: project.workspaceId } }, select: { id: true } }) : null;
    if (!member) throw new IssueError("Esa persona no es parte del equipo");
    if (project?.isPrivate && project.ownerId !== refs.assigneeUserId && !project.members.some((m) => m.userId === refs.assigneeUserId)) throw new IssueError("Este grupo es privado: primero dale acceso a esa persona");
  }
}

function issueUrl(projectId: string, key: string) {
  return `${getBaseUrl()}/projects/${projectId}/board?issue=${key}`;
}

// ---- Crear ----

export type CreateIssueInput = IssuePatch & { title: string };

export async function createIssue(projectId: string, input: CreateIssueInput, actor: Actor, options: { silent?: boolean } = {}): Promise<IssueWithRefs> {
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true, key: true, name: true, leadUserId: true, workspaceId: true } });
  if (!project || !project.key) throw new IssueError("Proyecto no encontrado", 404);

  const issueType = input.issueType ?? "TASK";
  const sprintId = issueType === "EPIC" ? null : input.sprintId ?? null;
  const epicId = issueType === "EPIC" ? null : input.epicId ?? null;
  const parentId = canHaveParent(issueType) ? input.parentId ?? null : null;
  await validateRefs(projectId, { sprintId, epicId, parentId, assigneeUserId: input.assigneeUserId, issueType });

  const status = issueType === "EPIC" ? "TODO" : input.status ?? "TODO";
  const now = new Date();

  const created = await prisma.$transaction(async (tx) => {
    const bumped = await tx.project.update({ where: { id: projectId }, data: { taskSeq: { increment: 1 } }, select: { taskSeq: true } });
    const top = await tx.task.aggregate({ where: { projectId, sprintId }, _max: { rank: true } });
    const epicCount = issueType === "EPIC" ? await tx.task.count({ where: { projectId, issueType: "EPIC" } }) : 0;

    return tx.task.create({
      data: {
        projectId,
        number: bumped.taskSeq,
        title: input.title,
        description: input.description ?? "",
        issueType,
        status,
        priority: input.priority ?? "MEDIA",
        storyPoints: input.storyPoints ?? null,
        labels: JSON.stringify(input.labels ?? []),
        readyDone: JSON.stringify(input.readyDone ?? []),
        readyExtra: JSON.stringify([...new Set(input.readyExtra ?? [])]),
        readyOff: JSON.stringify([...new Set(input.readyOff ?? [])]),
        rank: (top._max.rank ?? 0) + RANK_STEP,
        epicColor: issueType === "EPIC" ? input.epicColor ?? EPIC_COLORS[epicCount % EPIC_COLORS.length] : null,
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        assigneeUserId: input.assigneeUserId ?? null,
        reporterId: actor.id,
        epicId,
        parentId,
        checklist: JSON.stringify(input.checklist ?? []),
        sprintId,
        sprintAddedAt: sprintId ? now : null,
        completedAt: status === "DONE" ? now : null,
      },
      include: issueInclude,
    });
  });

  const key = formatIssueKey(project.key, created.number);
  await logHistory({ projectId, taskId: created.id, taskTitle: created.title, field: "ticket_creado", newValue: key, actor });

  if (!options.silent) {
    const sendId = newSendId(); // al encargado y a los demás les llega por separado, pero es un solo aviso
    await notifyProject(projectId, {
      title: `${key} creado en ${project.name}`,
      description: `**${actor.name}** creó ${ISSUE_TYPE_META[issueType as IssueType].label.toLowerCase()} «${created.title}»${
        created.assignee ? ` — asignado a ${created.assignee.name}` : ""
      }`,
      color: DISCORD_COLOR.created,
      excludeUserId: actor.id,
      kind: created.assigneeUserId ? "ASSIGNED" : "CREATED",
      groupKey: `created-${key}`,
      sendId,
      mentionUserIds: [created.assigneeUserId],
      url: issueUrl(projectId, key),
    });
    // Los demás a quienes les importa (quien lidera el proyecto y los responsables de su historia o épica) se enteran
    // en su resumen, tenga o no encargado. Va solo a las personas: los canales ya recibieron el aviso de arriba.
    const others = (await movementAudience(created, project.leadUserId, actor.id)).filter((id) => id !== created.assigneeUserId);
    await notifyUsers(others, {
      kind: "CREATED",
      title: `${key} creado en ${project.name}`,
      body: `${actor.name} creó «${created.title}»`,
      url: issueUrl(projectId, key),
      groupKey: `created-${key}`,
      workspaceId: project.workspaceId,
      from: { id: actor.id, sendId },
    });
  }

  return created;
}

// ---- Editar ----

export async function updateIssue(
  issueId: string,
  patch: IssuePatch,
  actor: Actor,
  options: { silent?: boolean } = {}
): Promise<IssueWithRefs> {
  const current = await prisma.task.findUnique({
    where: { id: issueId },
    include: { ...issueInclude, project: { select: { id: true, key: true, name: true, leadUserId: true } }, sprint: { select: { name: true, state: true } } },
  });
  if (!current) throw new IssueError("Ticket no encontrado", 404);
  const { project } = current;

  const issueType = (patch.issueType ?? current.issueType) as IssueType;
  const wasEpic = current.issueType === "EPIC";
  const data: Prisma.TaskUncheckedUpdateInput = {};
  const changes: Array<{ field: string; oldValue: string | null; newValue: string | null }> = [];
  const track = (field: string, oldValue: string | null, newValue: string | null) => {
    if (oldValue !== newValue) changes.push({ field, oldValue, newValue });
  };

  if (patch.title !== undefined && patch.title !== current.title) {
    data.title = patch.title;
    track("titulo_ticket", current.title, patch.title);
  }
  if (patch.description !== undefined && patch.description !== current.description) {
    data.description = patch.description;
    track("descripcion_ticket", null, "editada");
  }

  if (patch.issueType !== undefined && patch.issueType !== current.issueType) {
    data.issueType = patch.issueType;
    track("tipo_ticket", ISSUE_TYPE_META[current.issueType as IssueType]?.label ?? current.issueType, ISSUE_TYPE_META[patch.issueType].label);
    if (patch.issueType === "EPIC") {
      data.sprintId = null;
      data.epicId = null;
      data.sprintAddedAt = null;
      data.epicColor = current.epicColor ?? EPIC_COLORS[0];
    }
  }

  // Referencias (sprint / épica / encargado)
  const nextSprintId = issueType === "EPIC" ? null : patch.sprintId !== undefined ? patch.sprintId : current.sprintId;
  const nextEpicId = issueType === "EPIC" ? null : patch.epicId !== undefined ? patch.epicId : current.epicId;
  await validateRefs(
    project.id,
    {
      sprintId: patch.sprintId !== undefined && patch.sprintId !== current.sprintId ? nextSprintId : undefined,
      epicId: patch.epicId !== undefined && patch.epicId !== current.epicId ? nextEpicId : undefined,
      assigneeUserId: patch.assigneeUserId,
      issueType,
    },
    current.id
  );

  if (issueType !== "EPIC") {
    const blocked = validateLeaveActiveSprint({
      currentSprintState: current.sprint?.state ?? null,
      currentSprintId: current.sprintId,
      nextSprintId,
      actorRole: actor.role,
    });
    if (blocked) throw new IssueError(blocked, 403);
  }
  if (nextSprintId !== current.sprintId && issueType !== "EPIC") {
    data.sprintId = nextSprintId;
    data.sprintAddedAt = nextSprintId ? new Date() : null;
    const target = nextSprintId ? await prisma.sprint.findUnique({ where: { id: nextSprintId }, select: { name: true } }) : null;
    track("sprint_ticket", current.sprint?.name ?? "Backlog", target?.name ?? "Backlog");
  }
  if (nextEpicId !== current.epicId && issueType !== "EPIC") {
    data.epicId = nextEpicId;
    const target = nextEpicId ? await prisma.task.findUnique({ where: { id: nextEpicId }, select: { number: true, title: true } }) : null;
    track(
      "epica_ticket",
      current.epic ? `${formatIssueKey(project.key, current.epic.number)} ${current.epic.title}` : null,
      target ? `${formatIssueKey(project.key, target.number)} ${target.title}` : null
    );
  }
  if (patch.epicColor !== undefined && issueType === "EPIC") data.epicColor = patch.epicColor;

  // Historia padre: solo tareas y bugs; si el ticket cambia a otro tipo, se suelta.
  if (!canHaveParent(issueType)) {
    if (patch.parentId) throw new IssueError("Solo las tareas y los bugs pueden colgar de una historia");
    if (current.parentId) data.parentId = null;
  } else if (patch.parentId !== undefined && patch.parentId !== current.parentId) {
    await validateRefs(project.id, { parentId: patch.parentId, issueType }, current.id);
    data.parentId = patch.parentId;
    const target = patch.parentId ? await prisma.task.findUnique({ where: { id: patch.parentId }, select: { number: true, title: true } }) : null;
    const before = current.parentId ? await prisma.task.findUnique({ where: { id: current.parentId }, select: { number: true, title: true } }) : null;
    track(
      "historia_ticket",
      before ? `${formatIssueKey(project.key, before.number)} ${before.title}` : null,
      target ? `${formatIssueKey(project.key, target.number)} ${target.title}` : null
    );
  }
  if (patch.checklist !== undefined) {
    // Las subtareas solo se pueden asignar a personas del equipo del proyecto.
    const ids = [...new Set(patch.checklist.map((c) => c.assignee).filter((x): x is string => !!x))];
    if (ids.length) {
      const workspaceId = (await prisma.project.findUnique({ where: { id: project.id }, select: { workspaceId: true } }))?.workspaceId;
      const ok = workspaceId ? await prisma.membership.count({ where: { workspaceId, userId: { in: ids } } }) : 0;
      if (ok !== ids.length) throw new IssueError("Una subtarea está asignada a alguien que no es del equipo");
    }
    const before = parseChecklist(current.checklist);
    // Una subtarea que ya es un ticket sigue a ese ticket: se marca sola cuando el ticket está Hecho, y si el ticket ya no
    // existe (o es de otro proyecto) vuelve a ser una subtarea normal.
    const linkedIds = [...new Set(patch.checklist.map((c) => c.ticket).filter((x): x is string => !!x))];
    const linked = linkedIds.length ? new Map((await prisma.task.findMany({ where: { id: { in: linkedIds }, projectId: project.id }, select: { id: true, status: true } })).map((t) => [t.id, t.status])) : new Map<string, string>();
    patch.checklist = patch.checklist.map((c) => {
      if (!c.ticket) return { ...c, ticket: undefined };
      const st = linked.get(c.ticket);
      return st === undefined ? { ...c, ticket: undefined } : { ...c, done: st === "DONE" };
    });
    const same = JSON.stringify(before) === JSON.stringify(parseChecklist(JSON.stringify(patch.checklist)));
    if (!same) {
      data.checklist = JSON.stringify(patch.checklist);
      if (patch.checklist.length !== before.length) track("checklist_ticket", `${before.length}`, `${patch.checklist.length}`);
    }
  }

  let assigneeChanged = false;
  let newAssignee: { id: string; name: string } | null = current.assignee;
  if (patch.assigneeUserId !== undefined && patch.assigneeUserId !== current.assigneeUserId) {
    data.assigneeUserId = patch.assigneeUserId;
    newAssignee = patch.assigneeUserId ? await prisma.user.findUnique({ where: { id: patch.assigneeUserId }, select: { id: true, name: true } }) : null;
    track("encargado_ticket", current.assignee?.name ?? null, newAssignee?.name ?? "Sin asignar");
    assigneeChanged = true;
  }

  let becameDone = false;
  if (patch.status !== undefined && issueType !== "EPIC" && patch.status !== current.status) {
    data.status = patch.status;
    track("estado_ticket", STATUS_META[current.status as IssueStatus]?.label ?? current.status, STATUS_META[patch.status].label);
    if (patch.status === "DONE") {
      data.completedAt = new Date();
      becameDone = true;
    } else if (current.status === "DONE") {
      data.completedAt = null;
    }
  }

  if (patch.priority !== undefined && patch.priority !== current.priority) {
    data.priority = patch.priority;
    track("prioridad_ticket", PRIORITY_META[current.priority as Priority]?.label ?? current.priority, PRIORITY_META[patch.priority].label);
  }
  if (patch.storyPoints !== undefined && patch.storyPoints !== current.storyPoints) {
    data.storyPoints = patch.storyPoints;
    track("puntos_ticket", current.storyPoints == null ? null : String(current.storyPoints), patch.storyPoints == null ? null : String(patch.storyPoints));
  }
  if (patch.labels !== undefined) {
    const before = parseLabels(current.labels).join(", ");
    const after = patch.labels.join(", ");
    if (before !== after) {
      data.labels = JSON.stringify(patch.labels);
      track("etiquetas_ticket", before || null, after || null);
    }
  }
  if (patch.readyDone !== undefined) {
    const before = parseStringList(current.readyDone).join("|");
    if (before !== patch.readyDone.join("|")) {
      data.readyDone = JSON.stringify(patch.readyDone);
      track("listo_ticket", `${parseStringList(current.readyDone).length}`, `${patch.readyDone.length}`);
    }
  }
  if (patch.readyExtra !== undefined) {
    const next = [...new Set(patch.readyExtra)];
    if (parseStringList(current.readyExtra).join("|") !== next.join("|")) {
      data.readyExtra = JSON.stringify(next);
      track("listo_propio_ticket", `${parseStringList(current.readyExtra).length}`, `${next.length}`);
    }
  }
  if (patch.readyOff !== undefined) {
    const next = [...new Set(patch.readyOff)];
    if (parseStringList(current.readyOff).join("|") !== next.join("|")) {
      data.readyOff = JSON.stringify(next);
      track("listo_no_aplica_ticket", `${parseStringList(current.readyOff).length}`, `${next.length}`);
    }
  }
  if (patch.dueDate !== undefined) {
    const before = current.dueDate ? current.dueDate.toISOString().slice(0, 10) : null;
    const nextDate = patch.dueDate ? new Date(patch.dueDate) : null;
    const after = nextDate ? nextDate.toISOString().slice(0, 10) : null;
    if (before !== after) {
      data.dueDate = nextDate;
      track("fecha_limite_ticket", before, after);
    }
  }
  if (patch.rank !== undefined && patch.rank !== current.rank) data.rank = patch.rank;

  if (Object.keys(data).length === 0) return current;

  const updated = await prisma.$transaction(async (tx) => {
    // Si una historia deja de serlo, sus tareas quedan sueltas.
    if (current.issueType === "STORY" && issueType !== "STORY") await tx.task.updateMany({ where: { parentId: current.id }, data: { parentId: null } });
    // Si una épica pasa a ser otro tipo, sus hijos quedan sin épica.
    if (wasEpic && issueType !== "EPIC") await tx.task.updateMany({ where: { epicId: current.id }, data: { epicId: null } });
    return tx.task.update({ where: { id: issueId }, data, include: issueInclude });
  });

  const key = formatIssueKey(project.key, updated.number);
  for (const change of changes) {
    await logHistory({ projectId: project.id, taskId: updated.id, taskTitle: updated.title, ...change, actor });
  }
  // Si este ticket nació de una subtarea de otro, esa subtarea se marca o desmarca sola con su estado.
  if (updated.originId && updated.status !== current.status) await syncOriginChecklist(updated.originId, updated.id, updated.status === "DONE");

  if (!options.silent) {
    // A quién le importa este movimiento: responsable, reportó, involucrados y los responsables de su historia y épica.
    const statusMoved = updated.issueType !== "EPIC" && updated.status !== current.status;
    const audience = becameDone || statusMoved ? await movementAudience(updated, project.leadUserId, actor.id) : [];
    if (becameDone) {
      await notifyProject(project.id, {
        title: `${key} completado en ${project.name}`,
        description: `**${actor.name}** completó «${updated.title}»`,
        color: DISCORD_COLOR.done,
        excludeUserId: actor.id,
        kind: "COMPLETED",
        groupKey: `completed-${key}`,
        mentionUserIds: audience,
        url: issueUrl(project.id, key),
      });
    } else if (statusMoved) {
      // Movimientos intermedios (Por hacer, En progreso, Bloqueadas, En revisión): van en el resumen, una línea por ticket.
      await notifyProject(project.id, {
        title: `${key} pasó a ${STATUS_META[updated.status as IssueStatus]?.label ?? updated.status} en ${project.name}`,
        description: `**${actor.name}** movió «${updated.title}» de ${STATUS_META[current.status as IssueStatus]?.label ?? current.status} a ${STATUS_META[updated.status as IssueStatus]?.label ?? updated.status}`,
        color: DISCORD_COLOR.status,
        excludeUserId: actor.id,
        kind: "STATUS",
        groupKey: `status-${key}`,
        mentionUserIds: audience,
        url: issueUrl(project.id, key),
      });
    }
    if (assigneeChanged && newAssignee && newAssignee.id !== actor.id) {
      await notifyProject(project.id, {
        title: `${key} asignado en ${project.name}`,
        description: `**${actor.name}** asignó «${updated.title}» a ${newAssignee.name}`,
        color: DISCORD_COLOR.assigned,
        excludeUserId: actor.id,
        kind: "ASSIGNED",
        groupKey: `assigned-${key}`,
        mentionUserIds: [newAssignee.id],
        url: issueUrl(project.id, key),
      });
    }
  }

  return updated;
}

// ---- Mover (drag & drop) ----

export type MoveInput = {
  issueId: string;
  sprintId?: string | null;
  status?: IssueStatus;
  prevId?: string | null;
  nextId?: string | null;
};

async function rankOf(id: string | null | undefined): Promise<number | null> {
  if (!id) return null;
  const row = await prisma.task.findUnique({ where: { id }, select: { rank: true } });
  return row ? row.rank : null;
}

// Mueve un ticket (a otro sprint, otra columna del tablero y/o otra posición)
// y calcula su rank entre los dos vecinos que dejó el usuario.
export async function moveIssue(projectId: string, input: MoveInput, actor: Actor): Promise<IssueWithRefs> {
  const issue = await prisma.task.findUnique({ where: { id: input.issueId }, select: { id: true, projectId: true, sprintId: true } });
  if (!issue || issue.projectId !== projectId) throw new IssueError("Ticket no encontrado", 404);

  const targetSprintId = input.sprintId !== undefined ? input.sprintId : issue.sprintId;

  let prev = await rankOf(input.prevId);
  let next = await rankOf(input.nextId);
  if (needsRebalance(prev, next)) {
    const siblings = await prisma.task.findMany({
      where: { projectId, sprintId: targetSprintId, issueType: { not: "EPIC" } },
      orderBy: [{ rank: "asc" }, { createdAt: "asc" }],
      select: { id: true },
    });
    await prisma.$transaction(rebalance(siblings.map((s) => s.id)).map((r) => prisma.task.update({ where: { id: r.id }, data: { rank: r.rank } })));
    prev = await rankOf(input.prevId);
    next = await rankOf(input.nextId);
  }
  const rank = rankBetween(prev, next);

  return updateIssue(input.issueId, { sprintId: input.sprintId, status: input.status, rank }, actor);
}

// ---- Cambios en lote ----

export async function bulkUpdateIssues(
  projectId: string,
  ids: string[],
  patch: Pick<IssuePatch, "sprintId" | "priority" | "assigneeUserId" | "status" | "epicId">,
  actor: Actor
): Promise<number> {
  const found = await prisma.task.findMany({ where: { id: { in: ids }, projectId }, select: { id: true, status: true, assigneeUserId: true } });
  let count = 0;
  const changes: BulkChange[] = [];
  for (const row of found) {
    const updated = await updateIssue(row.id, patch, actor, { silent: true });
    changes.push({ before: row, after: updated });
    count++;
  }
  await notifyBulk(projectId, changes, actor);
  return count;
}

type BulkChange = { before: { status: string; assigneeUserId: string | null }; after: IssueWithRefs };

// Avisa a las personas de un cambio en lote con UN aviso por persona (no uno por ticket). NUNCA lanza.
async function notifyBulk(projectId: string, changes: BulkChange[], actor: Actor): Promise<void> {
  try {
    const assigned = changes.filter((c) => c.after.assigneeUserId && c.after.assigneeUserId !== c.before.assigneeUserId && c.after.assigneeUserId !== actor.id).map((c) => c.after);
    const moved = changes.filter((c) => c.after.issueType !== "EPIC" && c.after.status !== c.before.status).map((c) => c.after);
    if (assigned.length === 0 && moved.length === 0) return;
    const project = await prisma.project.findUnique({ where: { id: projectId }, select: { key: true, name: true, leadUserId: true, workspaceId: true } });
    if (!project) return;

    const keyOf = (t: IssueWithRefs) => formatIssueKey(project.key, t.number);
    // Con un solo ticket el aviso abre ese ticket; con varios, el tablero.
    const urlOf = (list: IssueWithRefs[]) => (list.length === 1 ? issueUrl(projectId, keyOf(list[0])) : `${getBaseUrl()}/projects/${projectId}/board`);
    const listOf = (list: IssueWithRefs[]) => `${list.slice(0, 4).map((t) => `${keyOf(t)} ${t.title}`).join(" · ")}${list.length > 4 ? ` y ${list.length - 4} más` : ""}`;

    if (assigned.length) {
      // En un lote todos quedan con el mismo encargado.
      await notifyUsers([assigned[0].assigneeUserId], {
        kind: "ASSIGNED",
        title: assigned.length === 1 ? `${keyOf(assigned[0])} asignado en ${project.name}` : `Te asignaron ${assigned.length} tickets en ${project.name}`,
        body: `${actor.name}: ${listOf(assigned)}`,
        url: urlOf(assigned),
        workspaceId: project.workspaceId,
        from: { id: actor.id, taskIds: assigned.map((t) => t.id), title: assigned.length === 1 ? undefined : `Asignaste ${assigned.length} tickets en ${project.name}` },
      });
    }
    if (moved.length) {
      const byPerson = new Map<string, IssueWithRefs[]>();
      for (const t of moved) for (const id of await movementAudience(t, project.leadUserId, actor.id)) byPerson.set(id, [...(byPerson.get(id) ?? []), t]);
      const status = moved[0].status as IssueStatus;
      const label = STATUS_META[status]?.label ?? status;
      const sends = new Map<string, string>(); // quienes reciben la misma lista comparten el envío
      for (const [id, list] of byPerson) {
        const same = list.map((t) => t.id).join(" ");
        const sendId = sends.get(same) ?? newSendId();
        sends.set(same, sendId);
        await notifyUsers([id], {
          kind: status === "DONE" ? "COMPLETED" : "STATUS",
          title: list.length === 1 ? `${keyOf(list[0])} pasó a ${label} en ${project.name}` : `${list.length} tickets pasaron a ${label} en ${project.name}`,
          body: `${actor.name}: ${listOf(list)}`,
          url: urlOf(list),
          workspaceId: project.workspaceId,
          from: { id: actor.id, sendId, taskIds: list.map((t) => t.id) },
        });
      }
    }
  } catch (err) {
    console.error("[tickets] no se pudo avisar del cambio en lote:", err);
  }
}

// ---- Borrar ----

export async function deleteIssue(issueId: string, actor: Actor): Promise<void> {
  const issue = await prisma.task.findUnique({ where: { id: issueId }, include: { project: { select: { id: true, key: true } } } });
  if (!issue) throw new IssueError("Ticket no encontrado", 404);
  await prisma.task.delete({ where: { id: issueId } });
  await logHistory({
    projectId: issue.project.id,
    taskTitle: issue.title,
    field: "ticket_eliminado",
    oldValue: formatIssueKey(issue.project.key, issue.number),
    actor,
  });
}

// ---- Buscar por clave ----

// La clave ("SAI-2") solo es única dentro de un equipo: se busca en el equipo indicado.
export async function findIssueByKey(key: string, workspaceId: string) {
  const parsed = parseIssueKey(key);
  if (!parsed) return null;
  const project = await prisma.project.findUnique({ where: { workspaceId_key: { workspaceId, key: parsed.projectKey } }, select: { id: true } });
  if (!project) return null;
  return prisma.task.findUnique({ where: { projectId_number: { projectId: project.id, number: parsed.number } }, include: issueInclude });
}


// Personas a las que les importa un movimiento del ticket (ver movementRecipients).
async function movementAudience(t: { id: string; assigneeUserId: string | null; reporterId: string | null; parentId: string | null; epicId: string | null }, leadId: string | null, actorId: string): Promise<string[]> {
  const parents = [t.parentId, t.epicId].filter((x): x is string => !!x);
  const [owners, involved] = await Promise.all([
    parents.length ? prisma.task.findMany({ where: { id: { in: parents } }, select: { assigneeUserId: true, reporterId: true } }) : Promise.resolve([]),
    prisma.taskInvolved.findMany({ where: { taskId: t.id }, select: { userId: true } }),
  ]);
  return movementRecipients({ assignee: t.assigneeUserId, reporter: t.reporterId, involved: involved.map((i) => i.userId), owners: owners.flatMap((o) => [o.assigneeUserId, o.reporterId]), lead: leadId, actor: actorId });
}

// ---- Subtarea convertida en ticket ----

// Marca (o desmarca) la subtarea del ticket de origen que apunta a este ticket.
export async function syncOriginChecklist(originId: string, ticketId: string, done: boolean): Promise<void> {
  const origin = await prisma.task.findUnique({ where: { id: originId }, select: { checklist: true } });
  if (!origin) return;
  const items = parseChecklist(origin.checklist);
  if (!items.some((i) => i.ticket === ticketId && i.done !== done)) return;
  await prisma.task.update({ where: { id: originId }, data: { checklist: JSON.stringify(items.map((i) => (i.ticket === ticketId ? { ...i, done } : i))) } });
}

// Convierte una subtarea (paso de la lista de un ticket) en un ticket propio, que sigue relacionado con el de origen:
//  - el ticket nuevo apunta al de origen (`originId`) y lo muestra en su ficha;
//  - la subtarea queda en la lista del origen, ligada al ticket nuevo, y se marca sola cuando el nuevo está Hecho.
// El ticket nuevo hereda de la subtarea su texto, responsable, fecha límite y si ya estaba hecha, y del origen su sprint,
// su prioridad y su lugar en la épica/historia.
export async function convertChecklistItem(originId: string, itemId: string, actor: Actor): Promise<{ issue: IssueWithRefs; key: string }> {
  const origin = await prisma.task.findUnique({ where: { id: originId }, include: { project: { select: { id: true, key: true, workspaceId: true } } } });
  if (!origin || !origin.project.key) throw new IssueError("Ticket no encontrado", 404);
  const items = parseChecklist(origin.checklist);
  const item = items.find((i) => i.id === itemId);
  if (!item) throw new IssueError("Esa subtarea no existe (guarda el ticket y vuelve a intentarlo)", 404);
  if (item.ticket && (await prisma.task.count({ where: { id: item.ticket } })) > 0) throw new IssueError("Esa subtarea ya es un ticket", 400);

  const assigneeOk = item.assignee && origin.project.workspaceId ? (await prisma.membership.count({ where: { userId: item.assignee, workspaceId: origin.project.workspaceId } })) > 0 : false;
  const isEpic = origin.issueType === "EPIC";
  const isStory = origin.issueType === "STORY";
  const created = await createIssue(
    origin.projectId,
    {
      title: item.text,
      issueType: "TASK",
      status: item.done ? "DONE" : "TODO",
      priority: origin.priority as Priority,
      assigneeUserId: assigneeOk ? item.assignee ?? null : null,
      dueDate: item.due ?? null,
      sprintId: isEpic ? null : origin.sprintId,
      epicId: isEpic ? origin.id : origin.epicId,
      parentId: isStory ? origin.id : origin.parentId,
    },
    actor
  );
  await prisma.task.update({ where: { id: created.id }, data: { originId: origin.id } });
  await prisma.task.update({ where: { id: origin.id }, data: { checklist: JSON.stringify(items.map((i) => (i.id === itemId ? { ...i, ticket: created.id, done: created.status === "DONE" } : i))) } });
  const key = formatIssueKey(origin.project.key, created.number);
  await logHistory({ projectId: origin.projectId, taskId: origin.id, taskTitle: origin.title, field: "subtarea_a_ticket", newValue: `${item.text} → ${key}`, actor });
  return { issue: created, key };
}
