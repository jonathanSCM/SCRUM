import { PRIORITIES, PRIORITY_META, type Priority } from "@/lib/scrum/constants";

// Orden de la tabla de Proyectos (código puro, con pruebas).
export const PROJECT_SORT_KEYS = ["activityAt", "createdAt", "key", "name", "priority", "status", "lead", "sprint", "sprintEnd", "progress"] as const;
export type ProjectSortKey = (typeof PROJECT_SORT_KEYS)[number];
export type ProjectSort = { key: ProjectSortKey; dir: "asc" | "desc" };

// Por defecto, primero los proyectos con actividad más reciente, sin importar cuándo se crearon.
export const DEFAULT_PROJECT_SORT: ProjectSort = { key: "activityAt", dir: "desc" };

// Sentido del primer clic en cada columna: fechas, prioridad y avance empiezan por lo más alto.
export function firstDir(key: ProjectSortKey): ProjectSort["dir"] {
  return key === "activityAt" || key === "createdAt" || key === "priority" || key === "progress" ? "desc" : "asc";
}

// Orden guardado en el navegador; si no se entiende, el predeterminado.
export function parseProjectSort(saved: string | null): ProjectSort {
  const [key, dir] = (saved ?? "").split(":");
  if (!(PROJECT_SORT_KEYS as readonly string[]).includes(key) || (dir !== "asc" && dir !== "desc")) return DEFAULT_PROJECT_SORT;
  return { key: key as ProjectSortKey, dir };
}

// Última actividad: lo más nuevo del historial del proyecto o, si no tiene, su creación.
export function lastActivity(createdAt: Date, lastChange: Date | null | undefined): Date {
  return lastChange && lastChange > createdAt ? lastChange : createdAt;
}

// Los proyectos no tienen prioridad propia: se toma la más alta entre sus tickets sin terminar.
export function topPriority(tasks: Array<{ status: string; priority: string }>): Priority | null {
  return PRIORITIES.find((p) => tasks.some((t) => t.status !== "DONE" && t.priority === p)) ?? null;
}

export function priorityWeight(priority: Priority | null): number {
  return priority ? PRIORITY_META[priority].weight : 0;
}
