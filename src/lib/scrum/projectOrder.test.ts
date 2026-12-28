import { describe, expect, it } from "vitest";
import { DEFAULT_PROJECT_SORT, firstDir, lastActivity, parseProjectSort, priorityWeight, topPriority } from "./projectOrder";

describe("orden de la tabla de Proyectos", () => {
  it("por defecto va primero la actividad más reciente", () => {
    expect(DEFAULT_PROJECT_SORT).toEqual({ key: "activityAt", dir: "desc" });
    expect(firstDir("activityAt")).toBe("desc");
    expect(firstDir("name")).toBe("asc");
  });

  it("la actividad es lo último del historial o, sin historial, la creación", () => {
    const creado = new Date("2026-01-10T12:00:00Z");
    expect(lastActivity(creado, new Date("2026-12-20T09:00:00Z")).toISOString()).toBe("2026-12-20T09:00:00.000Z");
    expect(lastActivity(creado, null)).toBe(creado);
    expect(lastActivity(creado, new Date("2025-12-31T00:00:00Z"))).toBe(creado);
  });

  it("la prioridad es la más alta entre los tickets sin terminar", () => {
    expect(topPriority([{ status: "DONE", priority: "URGENTE" }, { status: "TODO", priority: "BAJA" }, { status: "IN_REVIEW", priority: "ALTA" }])).toBe("ALTA");
    expect(topPriority([{ status: "DONE", priority: "URGENTE" }])).toBeNull();
    expect(topPriority([])).toBeNull();
    expect(priorityWeight("URGENTE")).toBeGreaterThan(priorityWeight("ALTA"));
    expect(priorityWeight("BAJA")).toBeGreaterThan(priorityWeight(null));
  });

  it("recupera el orden guardado y descarta lo que no entiende", () => {
    expect(parseProjectSort("priority:asc")).toEqual({ key: "priority", dir: "asc" });
    for (const malo of [null, "", "otra:asc", "name:arriba", "{}"]) expect(parseProjectSort(malo)).toEqual(DEFAULT_PROJECT_SORT);
  });
});
