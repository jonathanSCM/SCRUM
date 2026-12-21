// Qué puede hacer un token IA. Lista cerrada: todo lo que no esté acá se rechaza
// (borrar, usuarios, estados, tokens, iniciar o completar sprints, ajustes…).
// Código puro: lo usa el middleware (edge) y las pruebas.

const ID = "[A-Za-z0-9_-]+";

const RULES: Array<{ method: string; path: RegExp }> = [
  // Lectura
  { method: "GET", path: new RegExp(`^/api/ai/(projects|users)(/${ID})?$`) },
  { method: "GET", path: new RegExp(`^/api/issues/by-key/[^/]+$`) },
  { method: "GET", path: /^\/api\/search$/ },
  { method: "GET", path: new RegExp(`^/api/projects/${ID}/export-json$`) },
  // Reuniones: lista, detalle y texto de la transcripción y los subtítulos (las rutas de audio no están permitidas).
  // Archivos y enlaces de tareas y proyectos (lectura y descarga), y todas las presentaciones con su proyecto.
  { method: "GET", path: new RegExp(`^/api/attachments/${ID}$`) },
  { method: "GET", path: new RegExp(`^/api/projects/${ID}/resources$`) },
  { method: "GET", path: new RegExp(`^/api/resources/${ID}$`) },
  { method: "GET", path: new RegExp(`^/api/resources/${ID}/file$`) },
  // Subir: adjuntar archivos a una tarea y agregar enlaces o archivos a un proyecto. Nunca borrar.
  { method: "POST", path: new RegExp(`^/api/issues/${ID}/attachments$`) },
  { method: "POST", path: new RegExp(`^/api/issues/${ID}/uploads$`) },
  { method: "PUT", path: new RegExp(`^/api/uploads/${ID}/chunks/\\d+$`) },
  { method: "POST", path: new RegExp(`^/api/uploads/${ID}/complete$`) },
  { method: "POST", path: new RegExp(`^/api/projects/${ID}/resources$`) },
  { method: "GET", path: /^\/api\/presentations$/ },
  { method: "GET", path: /^\/api\/meetings$/ },
  { method: "GET", path: new RegExp(`^/api/meetings/${ID}$`) },
  { method: "GET", path: new RegExp(`^/api/meetings/${ID}/recordings$`) },
  // Servidor MCP (conector de Claude): cada herramienta llama a estas mismas rutas con el token (sus permisos).
  { method: "POST", path: /^\/api\/mcp$/ },
  // Crear proyectos, sprints (sin iniciar), tickets y notas; mover; comentar
  { method: "POST", path: /^\/api\/meetings$/ },
  { method: "PATCH", path: new RegExp(`^/api/meetings/${ID}$`) },
  { method: "POST", path: /^\/api\/presentations$/ },
  { method: "POST", path: new RegExp(`^/api/presentations/folders/${ID}/files$`) },
  { method: "POST", path: /^\/api\/ai\/import$/ },
  { method: "POST", path: /^\/api\/ai\/changes$/ },
  { method: "POST", path: /^\/api\/projects$/ },
  { method: "POST", path: new RegExp(`^/api/projects/${ID}/(issues|move|bulk|sprints|notes)$`) },
  { method: "POST", path: new RegExp(`^/api/issues/${ID}/comments$`) },
  { method: "POST", path: new RegExp(`^/api/notes/${ID}/tickets$`) },
  // Editar
  { method: "PATCH", path: new RegExp(`^/api/projects/${ID}$`) },
  { method: "PATCH", path: new RegExp(`^/api/issues/${ID}$`) },
  // Involucrados de un ticket (reemplaza la lista; solo personas del proyecto).
  { method: "PUT", path: new RegExp(`^/api/issues/${ID}/involved$`) },
  // Presentaciones: reemplazar el HTML, imagen y textos de vista previa. Activar o desactivar un link
  // no se permite con token (lo valida la propia ruta PATCH). Nunca borrar.
  { method: "GET", path: new RegExp(`^/api/presentations/files/${ID}$`) },
  { method: "POST", path: new RegExp(`^/api/presentations/files/${ID}/replace$`) },
  { method: "POST", path: new RegExp(`^/api/presentations/files/${ID}/preview$`) },
  { method: "PATCH", path: new RegExp(`^/api/presentations/files/${ID}$`) },
  { method: "PATCH", path: new RegExp(`^/api/notes/${ID}$`) },
];

// Borrados que un token puede hacer SOLO si su dueño activó "permitir borrar" (se comprueba en apiUser,
// porque el middleware no consulta la base). Nunca proyectos, sprints, personas ni equipos.
const DELETE_RULES: RegExp[] = [new RegExp(`^/api/issues/${ID}$`), new RegExp(`^/api/notes/${ID}$`), new RegExp(`^/api/comments/${ID}$`)];

export function isDeletableByToken(method: string, pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return method.toUpperCase() === "DELETE" && DELETE_RULES.some((r) => r.test(path));
}

export function isAllowedForToken(method: string, pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  // La extensión de Meet usa su propio token (scope EXTENSION); la ruta comprueba que lo sea (un token IA no pasa).
  if (/^\/api\/extension\//.test(path)) return true;
  return RULES.some((r) => r.method === method.toUpperCase() && r.path.test(path));
}
