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
    description: "Lista reuniones en un rango de hasta 120 días. Usa fechas ISO 8601 con zona horaria.",
    inputSchema: { type: "object", properties: { from: str("Inicio ISO 8601, ej. 2026-12-18T00:00:00Z"), to: str("Fin ISO 8601") }, required: ["from", "to"] },
    build: (a) => ({ method: "GET", path: `/api/meetings?from=${enc(a.from)}&to=${enc(a.to)}` }),
  },
  {
    name: "ver_reunion", description: "Consulta una reunión, sus invitados y el enlace de videollamada.",
    inputSchema: { type: "object", properties: { meetingId: str("Id de la reunión") }, required: ["meetingId"] },
    build: (a) => ({ method: "GET", path: `/api/meetings/${enc(a.meetingId)}` }),
  },
  {
    name: "agendar_reunion", description: "Agenda una reunión en SCRUM. El enlace de videollamada es opcional. Para invitar a todo el equipo se requiere ser líder.",
    inputSchema: { type: "object", properties: {
      title: str("Título"), startsAt: str("Fecha y hora ISO 8601 en UTC"), durationMin: { type: "integer", minimum: 5, maximum: 720 },
      meetUrl: opt("Enlace de videollamada"), description: opt("Descripción"), projectId: opt("Id del proyecto"),
      everyone: { type: "boolean", description: "Invitar a todo el equipo" },
      userIds: { type: "array", items: { type: "string" }, description: "Invitados si everyone es false" },
      announce: { type: "boolean", description: "Publicar aviso" },
      tz: opt("Zona IANA para recurrencia"),
      repeat: { type: "object", properties: { freq: { type: "string", enum: ["DAILY", "WEEKLY", "MONTHLY"] }, interval: { type: "integer" }, weekdays: { type: "array", items: { type: "integer" } }, until: { type: "string" }, count: { type: "integer" } }, required: ["freq"] },
    }, required: ["title", "startsAt"] },
    build: (a) => ({ method: "POST", path: "/api/meetings", body: pick(a, ["title", "startsAt", "durationMin", "meetUrl", "description", "projectId", "everyone", "userIds", "announce", "tz", "repeat"]) }),
  },
  {
    name: "actualizar_reunion", description: "Modifica o reprograma una reunión existente.",
    inputSchema: { type: "object", properties: {
      meetingId: str("Id de la reunión"), title: opt("Título"), startsAt: opt("Fecha ISO 8601 en UTC"),
      durationMin: { type: "integer", minimum: 5, maximum: 720 }, meetUrl: opt("Enlace de videollamada"),
      description: opt("Descripción"), projectId: { type: ["string", "null"] }, everyone: { type: "boolean" },
      userIds: { type: "array", items: { type: "string" } }, scope: { type: "string", enum: ["one", "following", "all"] }, tz: opt("Zona IANA"),
    }, required: ["meetingId"] },
    build: (a) => ({ method: "PATCH", path: `/api/meetings/${enc(a.meetingId)}`, body: pick(a, ["title", "startsAt", "durationMin", "meetUrl", "description", "projectId", "everyone", "userIds", "scope", "tz"]) }),
  },
  {
    name: "cancelar_reunion", description: "Cancela una reunión o una parte de una serie recurrente.",
    inputSchema: { type: "object", properties: { meetingId: str("Id de la reunión"), scope: { type: "string", enum: ["one", "following", "all"] } }, required: ["meetingId"] },
    build: (a) => ({ method: "PATCH", path: `/api/meetings/${enc(a.meetingId)}`, body: { canceled: true, ...pick(a, ["scope"]) } }),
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
    description: "Lista carpetas, proyectos y presentaciones con sus enlaces públicos si PRESENTATIONS_HOST está configurado.",
    inputSchema: { type: "object", properties: {} },
    build: () => ({ method: "GET", path: "/api/presentations" }),
  },
  {
    name: "ver_presentacion", description: "Consulta los datos y el enlace público de una presentación.",
    inputSchema: { type: "object", properties: { fileId: str("Id de la presentación") }, required: ["fileId"] },
    build: (a) => ({ method: "GET", path: `/api/presentations/files/${enc(a.fileId)}` }),
  },
  {
    name: "crear_carpeta_presentaciones", description: "Crea una carpeta de presentaciones vinculada opcionalmente a un proyecto.",
    inputSchema: { type: "object", properties: { name: str("Nombre"), projectId: opt("Id del proyecto") }, required: ["name"] },
    build: (a) => ({ method: "POST", path: "/api/presentations", body: pick(a, ["name", "projectId"]) }),
  },
  {
    name: "publicar_presentacion", description: "Publica un HTML en una carpeta. Máximo 10 MB por archivo y 50 MB por carpeta. Devuelve el enlace público.",
    inputSchema: { type: "object", properties: { folderId: str("Id de carpeta"), filename: str("Nombre .html"), base64: str("HTML codificado en base64") }, required: ["folderId", "filename", "base64"] },
    build: (a) => ({ method: "POST", path: `/api/presentations/folders/${enc(a.folderId)}/files`, file: { filename: String(a.filename), mimeType: "text/html", base64: String(a.base64) } }),
  },
  {
    name: "reemplazar_presentacion", description: "Reemplaza el HTML conservando el enlace público.",
    inputSchema: { type: "object", properties: { fileId: str("Id de presentación"), attachmentId: str("Id de un adjunto de tarea con el HTML (recomendado para archivos grandes)"), filename: str("Nombre .html"), base64: str("HTML en base64, solo si no usas attachmentId") }, required: ["fileId"] },
    build: (a) => a.attachmentId
      ? { method: "POST", path: `/api/presentations/files/${enc(a.fileId)}/replace`, body: { attachmentId: String(a.attachmentId) } }
      : { method: "POST", path: `/api/presentations/files/${enc(a.fileId)}/replace`, file: { filename: String(a.filename), mimeType: "text/html", base64: String(a.base64) } },
  },
  {
    name: "configurar_presentacion", description: "Configura etiquetas, estado y textos de la vista previa al compartir.",
    inputSchema: { type: "object", properties: { fileId: str("Id de presentación"), active: { type: "boolean" }, tags: { type: "array", items: { type: "string" } }, previewTitle: { type: ["string", "null"] }, previewDescription: { type: ["string", "null"] }, resetPreviewImage: { type: "boolean" } }, required: ["fileId"] },
    build: (a) => ({ method: "PATCH", path: `/api/presentations/files/${enc(a.fileId)}`, body: pick(a, ["active", "tags", "previewTitle", "previewDescription", "resetPreviewImage"]) }),
  },
  {
    name: "subir_imagen_vista_previa", description: "Configura la imagen social de una presentación. PNG, JPG o WebP de hasta 5 MB.",
    inputSchema: { type: "object", properties: { fileId: str("Id de presentación"), attachmentId: str("Id de un adjunto de tarea con la imagen"), filename: str("Nombre de imagen"), base64: str("Imagen en base64, solo si no usas attachmentId") }, required: ["fileId"] },
    build: (a) => a.attachmentId
      ? { method: "POST", path: `/api/presentations/files/${enc(a.fileId)}/preview`, body: { attachmentId: String(a.attachmentId) } }
      : { method: "POST", path: `/api/presentations/files/${enc(a.fileId)}/preview`, file: { filename: String(a.filename), mimeType: "application/octet-stream", base64: String(a.base64) } },
  },
  {
    name: "adjuntar_enlace",
    description: "Agrega un enlace (Drive u otro) a una tarea. Devuelve el enlace creado.",
    inputSchema: { type: "object", properties: { projectId: str("Id del proyecto de la tarea"), taskId: str("Id de la tarea"), url: str("Enlace completo, https://…"), title: opt("Título (opcional)") }, required: ["projectId", "taskId", "url"] },
    build: (a) => ({ method: "POST", path: `/api/projects/${enc(a.projectId)}/resources`, body: { url: a.url, title: a.title || undefined, taskId: a.taskId } }),
  },
  {
    name: "iniciar_subida_archivo",
    description: "Paso 1 de una subida grande (hasta 50 MB): indica tarea, nombre y tamaño en bytes. Devuelve uploadId y el tamaño de cada parte (256 KB). Luego llama a subir_parte_archivo por cada parte y a completar_subida_archivo.",
    inputSchema: { type: "object", properties: { taskId: str("Id de la tarea"), filename: str("Nombre con extensión"), mimeType: opt("Tipo MIME"), size: { type: "integer", description: "Tamaño del archivo en bytes" } }, required: ["taskId", "filename", "size"] },
    build: (a) => ({ method: "POST", path: `/api/issues/${enc(a.taskId)}/uploads`, body: { filename: String(a.filename), mimeType: a.mimeType ? String(a.mimeType) : undefined, size: Number(a.size) } }),
  },
  {
    name: "subir_parte_archivo",
    description: "Paso 2: envía una parte de 256 KB (en base64). index empieza en 0. La última parte puede ser más chica. Reenviar una parte la reemplaza.",
    inputSchema: { type: "object", properties: { uploadId: str("uploadId de iniciar_subida_archivo"), index: { type: "integer", description: "Número de parte, desde 0" }, base64: str("Contenido de la parte en base64") }, required: ["uploadId", "index", "base64"] },
    build: (a) => ({ method: "PUT", path: `/api/uploads/${enc(a.uploadId)}/chunks/${Number(a.index)}`, body: { base64: String(a.base64) } }),
  },
  {
    name: "completar_subida_archivo",
    description: "Paso 3: junta las partes y crea el adjunto en la tarea. Devuelve el adjunto creado.",
    inputSchema: { type: "object", properties: { uploadId: str("uploadId de iniciar_subida_archivo") }, required: ["uploadId"] },
    build: (a) => ({ method: "POST", path: `/api/uploads/${enc(a.uploadId)}/complete` }),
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
