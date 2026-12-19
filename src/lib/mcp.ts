// Servidor MCP del Scrum (código puro). Cada herramienta llama a una ruta EXISTENTE con el mismo token,
// así que los permisos son los de esa ruta (y los de la lista cerrada de tokens IA). Nada nuevo se abre.

export type ToolCall = {
  method: "GET" | "POST" | "PATCH" | "PUT";
  path: string;
  body?: Record<string, unknown>;
  // Archivo a subir (multipart, campo "file"): el contenido llega en base64.
  file?: { filename: string; mimeType: string; base64: string };
};
type ToolDef = { name: string; description: string; inputSchema: Record<string, unknown>; build: (a: Record<string, any>) => ToolCall };

const str = (d: string) => ({ type: "string", description: d });
const opt = (d: string) => ({ type: "string", description: d });
const enumOf = (values: readonly string[], d: string) => ({ type: "string", enum: [...values], description: d });
const STATUS = ["TODO", "IN_PROGRESS", "BLOCKED", "IN_REVIEW", "DONE"] as const;
const TYPE = ["EPIC", "STORY", "TASK", "BUG"] as const;
const PRIO = ["URGENTE", "ALTA", "MEDIA", "BAJA"] as const;

export const TOOLS: ToolDef[] = [
  { name: "listar_proyectos", description: "Lista los proyectos del equipo.", inputSchema: { type: "object", properties: {} }, build: () => ({ method: "GET", path: "/api/ai/projects" }) },
  { name: "ver_proyecto", description: "Detalle de un proyecto con sus tickets.", inputSchema: { type: "object", properties: { projectId: str("Id del proyecto") }, required: ["projectId"] }, build: (a) => ({ method: "GET", path: `/api/ai/projects/${enc(a.projectId)}` }) },
  { name: "ver_ticket", description: "Detalle de un ticket por su clave (ej. PRO-12), con comentarios e historial.", inputSchema: { type: "object", properties: { key: str("Clave del ticket, ej. PRO-12") }, required: ["key"] }, build: (a) => ({ method: "GET", path: `/api/issues/by-key/${enc(a.key)}` }) },
  {
    name: "crear_proyecto",
    description: "Crea un proyecto nuevo con su clave.",
    inputSchema: { type: "object", properties: { name: str("Nombre"), key: opt("Clave corta, ej. PRO (opcional)"), description: opt("Descripción (opcional)") }, required: ["name"] },
    build: (a) => ({ method: "POST", path: "/api/projects", body: pick(a, ["name", "key", "description"]) }),
  },
  {
    name: "crear_ticket",
    description: "Crea un ticket en un proyecto.",
    inputSchema: {
      type: "object",
      properties: { projectId: str("Id del proyecto"), title: str("Título"), description: opt("Descripción"), issueType: enumOf(TYPE, "Tipo"), status: enumOf(STATUS, "Estado"), priority: enumOf(PRIO, "Prioridad"), storyPoints: { type: "number", description: "Puntos (opcional)" }, assigneeUserId: opt("Id del encargado (de listar_personas)"), epicId: opt("Id de la épica a la que pertenece (de ver_proyecto)"), parentId: opt("Id de la historia padre (de ver_proyecto)") },
      required: ["projectId", "title"],
    },
    build: (a) => ({ method: "POST", path: `/api/projects/${enc(a.projectId)}/issues`, body: pick(a, ["title", "description", "issueType", "status", "priority", "storyPoints", "assigneeUserId", "epicId", "parentId"]) }),
  },
  {
    name: "actualizar_ticket",
    description: "Cambia campos de un ticket (título, descripción, tipo, prioridad, puntos).",
    inputSchema: {
      type: "object",
      properties: { issueId: str("Id del ticket"), title: opt("Título"), description: opt("Descripción"), issueType: enumOf(TYPE, "Tipo"), priority: enumOf(PRIO, "Prioridad"), storyPoints: { type: "number" }, assigneeUserId: opt("Id del encargado (de listar_personas); vacío para quitarlo"), epicId: opt("Id de la épica; vacío para quitarla"), parentId: opt("Id de la historia padre; vacío para quitarla") },
      required: ["issueId"],
    },
    build: (a) => ({ method: "PATCH", path: `/api/issues/${enc(a.issueId)}`, body: pick(a, ["title", "description", "issueType", "priority", "storyPoints", "assigneeUserId", "epicId", "parentId"]) }),
  },
  {
    name: "mover_ticket",
    description: "Mueve un ticket de estado (y opcionalmente de sprint).",
    inputSchema: { type: "object", properties: { projectId: str("Id del proyecto"), issueId: str("Id del ticket"), status: enumOf(STATUS, "Nuevo estado"), sprintId: opt("Id del sprint (opcional)") }, required: ["projectId", "issueId"] },
    build: (a) => ({ method: "POST", path: `/api/projects/${enc(a.projectId)}/move`, body: pick(a, ["issueId", "status", "sprintId"]) }),
  },
  {
    name: "comentar_ticket",
    description: "Agrega un comentario a un ticket.",
    inputSchema: { type: "object", properties: { issueId: str("Id del ticket"), body: str("Texto del comentario") }, required: ["issueId", "body"] },
    build: (a) => ({ method: "POST", path: `/api/issues/${enc(a.issueId)}/comments`, body: { body: a.body } }),
  },
  {
    name: "listar_reuniones",
    description: "Lista las reuniones de un rango de fechas (máximo 120 días). Devuelve id, título, fecha y proyecto.",
    inputSchema: { type: "object", properties: { from: str("Desde, AAAA-MM-DD"), to: str("Hasta, AAAA-MM-DD") }, required: ["from", "to"] },
    build: (a) => ({ method: "GET", path: `/api/meetings?from=${enc(a.from)}&to=${enc(a.to)}` }),
  },
  {
    name: "listar_recursos",
    description: "Archivos y enlaces (Drive u otros) de un proyecto. Con taskId, solo los de esa tarea.",
    inputSchema: { type: "object", properties: { projectId: str("Id del proyecto"), taskId: str("Id de la tarea (opcional)") }, required: ["projectId"] },
    build: (a) => ({ method: "GET", path: `/api/projects/${enc(a.projectId)}/resources${a.taskId ? `?task=${enc(a.taskId)}` : ""}` }),
  },
  {
    name: "descargar_archivo",
    description: "Descarga un archivo subido a una tarea (tipo adjunto) o a un proyecto (tipo recurso). Devuelve el contenido en base64 y el nombre. Los enlaces no se descargan: usa listar_recursos y toma su url.",
    inputSchema: { type: "object", properties: { tipo: enumOf(["adjunto", "recurso"], "adjunto = archivo de tarea; recurso = archivo del proyecto"), id: str("Id del archivo") }, required: ["tipo", "id"] },
    build: (a) => ({ method: "GET", path: a.tipo === "adjunto" ? `/api/attachments/${enc(a.id)}` : `/api/resources/${enc(a.id)}/file` }),
  },
  {
    name: "listar_presentaciones",
    description: "Todas las carpetas de presentaciones (con su proyecto vinculado, si tiene) y sus archivos, con el enlace público de cada uno.",
    inputSchema: { type: "object", properties: {} },
    build: () => ({ method: "GET", path: "/api/presentations" }),
  },
  {
    name: "adjuntar_enlace",
    description: "Agrega un enlace (Drive u otro) a una tarea. Devuelve el enlace creado.",
    inputSchema: { type: "object", properties: { projectId: str("Id del proyecto de la tarea"), taskId: str("Id de la tarea"), url: str("Enlace completo, https://…"), title: opt("Título (opcional)") }, required: ["projectId", "taskId", "url"] },
    build: (a) => ({ method: "POST", path: `/api/projects/${enc(a.projectId)}/resources`, body: { url: a.url, title: a.title || undefined, taskId: a.taskId } }),
  },
  {
    name: "adjuntar_archivo",
    description: "Sube un archivo a una tarea. El contenido va en base64 (máximo 5 MB). Devuelve el adjunto creado.",
    inputSchema: { type: "object", properties: { taskId: str("Id de la tarea"), filename: str("Nombre del archivo, con extensión"), mimeType: opt("Tipo MIME, por ejemplo application/pdf"), base64: str("Contenido del archivo en base64") }, required: ["taskId", "filename", "base64"] },
    build: (a) => ({ method: "POST", path: `/api/issues/${enc(a.taskId)}/attachments`, file: { filename: String(a.filename), mimeType: String(a.mimeType || "application/octet-stream"), base64: String(a.base64) } }),
  },
  {
    name: "crear_epica",
    description: "Crea una épica en un proyecto. Las historias y tareas se agrupan después con epicId.",
    inputSchema: { type: "object", properties: { projectId: str("Id del proyecto"), title: str("Título de la épica"), description: opt("Descripción"), priority: enumOf(PRIO, "Prioridad"), assigneeUserId: opt("Id del encargado (de listar_personas)") }, required: ["projectId", "title"] },
    build: (a) => ({ method: "POST", path: `/api/projects/${enc(a.projectId)}/issues`, body: { issueType: "EPIC", ...pick(a, ["title", "description", "priority", "assigneeUserId"]) } }),
  },
  {
    name: "asignar_involucrados",
    description: "Reemplaza la lista de involucrados de un ticket (además del encargado). Solo cuenta a personas del proyecto.",
    inputSchema: { type: "object", properties: { issueId: str("Id del ticket"), userIds: { type: "array", items: { type: "string" }, description: "Ids de las personas (de listar_personas)" } }, required: ["issueId", "userIds"] },
    build: (a) => ({ method: "PUT", path: `/api/issues/${enc(a.issueId)}/involved`, body: { userIds: Array.isArray(a.userIds) ? a.userIds : [] } }),
  },
  {
    name: "listar_personas",
    description: "Personas del equipo con su id, nombre y correo. Usa esos ids para asignar encargados e involucrados.",
    inputSchema: { type: "object", properties: {} },
    build: () => ({ method: "GET", path: "/api/ai/users" }),
  },
  {
    name: "ver_transcripciones",
    description: "Grabaciones de una reunión con su transcripción y subtítulos (texto; no incluye audio).",
    inputSchema: { type: "object", properties: { meetingId: str("Id de la reunión (de listar_reuniones)") }, required: ["meetingId"] },
    build: (a) => ({ method: "GET", path: `/api/meetings/${enc(a.meetingId)}/recordings` }),
  },
];

function enc(v: unknown) {
  return encodeURIComponent(String(v ?? ""));
}
function pick(a: Record<string, any>, keys: string[]) {
  const out: Record<string, unknown> = {};
  for (const k of keys) if (a[k] !== undefined) out[k] = a[k];
  return out;
}

export function toolByName(name: string) {
  return TOOLS.find((t) => t.name === name);
}

export const SERVER_INFO = { name: "scrum-proshop", version: "1.0.0" };
export const PROTOCOL_VERSION = "2025-03-26";
