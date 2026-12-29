import type { NoticeKind } from "./notifPolicy";
import type { SeenInfo } from "./noticeSeen";

// Agrupa los avisos de la bandeja para mostrarlos juntos (código puro): los del mismo ticket y los del mismo chat.
// No cambia nada de lo guardado: es solo la forma de mostrarlos. El destino sale del enlace de cada aviso.

export type InboxNotice = {
  id: string;
  kind: NoticeKind | string;
  label: string;
  title: string;
  body: string;
  url: string | null;
  count: number;
  priority: string;
  createdAt: string;
  readAt: string | null;
  pending: boolean;
  seen?: SeenInfo | null; // quiénes ya lo vieron; null en los que manda el sistema o son de antes de registrarlo
};

export type NoticeGroup = {
  key: string;
  label: string; // "PRO-12", "Chat" o "" si el aviso va solo
  items: InboxNotice[]; // el más nuevo primero
  unread: number; // avisos sin leer del grupo
  total: number; // novedades sumando las repetidas de cada aviso
};

// A qué ticket o chat pertenece un aviso. Dos equipos pueden tener la misma clave (SAI-2): por eso cuenta también el proyecto.
export function noticeTarget(n: Pick<InboxNotice, "id" | "url">): { key: string; label: string } {
  const alone = { key: `one:${n.id}`, label: "" };
  if (!n.url) return alone;
  let url: URL;
  try {
    url = new URL(n.url, "http://scrum.local");
  } catch {
    return alone;
  }
  const issue = url.searchParams.get("issue");
  const project = url.pathname.match(/^\/projects\/([^/]+)/)?.[1];
  if (issue && project) return { key: `issue:${project}:${issue.toUpperCase()}`, label: issue.toUpperCase() };
  const channel = url.searchParams.get("canal");
  if (channel && url.pathname === "/chat") return { key: `chat:${channel}`, label: "Chat" };
  return alone;
}

export function groupNotices(items: InboxNotice[]): NoticeGroup[] {
  const time = (n: InboxNotice) => new Date(n.createdAt).getTime();
  const groups = new Map<string, NoticeGroup>();
  for (const n of [...items].sort((a, b) => time(b) - time(a))) {
    const { key, label } = noticeTarget(n);
    const g = groups.get(key) ?? { key, label, items: [], unread: 0, total: 0 };
    g.items.push(n);
    if (!n.readAt) g.unread++;
    g.total += Math.max(1, n.count);
    groups.set(key, g);
  }
  return [...groups.values()]; // ya salen por su aviso más nuevo
}

// Enlace interno al que lleva un aviso, o null si apunta fuera de la app.
export function internalPath(url: string, origin: string): string | null {
  const path = url.startsWith(origin) ? url.slice(origin.length) || "/" : url;
  return path.startsWith("/") && !path.startsWith("//") ? path : null;
}
