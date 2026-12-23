import { describe, expect, it } from "vitest";
import { groupNotices, internalPath, noticeTarget, type InboxNotice } from "./notifGroups";
import { DEFAULT_KEEP_READ_DAYS, DEFAULT_PREFS, EVERYTHING_INSTANT, KEEP_READ_OPTIONS, KEEP_UNREAD_DAYS, normalizePrefs, planDelivery } from "./notifPolicy";

const at = (min: number) => new Date(Date.UTC(2026, 11, 21, 12, min)).toISOString();
const notice = (p: Partial<InboxNotice>): InboxNotice => ({ id: "n", kind: "COMMENT", label: "Comentarios", title: "t", body: "", url: null, count: 1, priority: "default", createdAt: at(0), readAt: null, pending: false, ...p });

describe("agrupar los avisos de la bandeja (SCP-82)", () => {
  it("junta los del mismo ticket aunque el enlace sea absoluto o relativo", () => {
    const groups = groupNotices([
      notice({ id: "a", url: "/projects/p1/board?issue=PRO-1", createdAt: at(1) }),
      notice({ id: "b", kind: "MENTION", url: "https://scrum.test/projects/p1/board?issue=PRO-1", createdAt: at(5), readAt: at(6), count: 3 }),
      notice({ id: "c", url: "/projects/p1/board?issue=PRO-2", createdAt: at(3) }),
    ]);
    expect(groups.map((g) => g.label)).toEqual(["PRO-1", "PRO-2"]);
    expect(groups[0]).toMatchObject({ unread: 1, total: 4 });
    expect(groups[0].items.map((i) => i.id)).toEqual(["b", "a"]); // el más nuevo primero
  });
  it("no mezcla la misma clave de dos proyectos (equipos distintos)", () => {
    expect(noticeTarget({ id: "a", url: "/projects/p1/board?issue=SAI-2" }).key).not.toBe(noticeTarget({ id: "b", url: "/projects/p2/board?issue=SAI-2" }).key);
  });
  it("junta los del mismo chat y deja solos a los demás", () => {
    const groups = groupNotices([notice({ id: "a", url: "/chat?canal=c1" }), notice({ id: "b", url: "/chat?canal=c1" }), notice({ id: "c", url: "/chat?canal=c2" }), notice({ id: "d" }), notice({ id: "e" }), notice({ id: "f", url: "/projects/p1/backlog" })]);
    expect(groups.map((g) => g.items.length).sort()).toEqual([1, 1, 1, 1, 2]);
  });
  it("un enlace raro no rompe la lista", () => {
    expect(noticeTarget({ id: "x", url: "http://[" }).key).toBe("one:x");
    expect(groupNotices([])).toEqual([]);
  });
  it("solo navega dentro de la app a sus propios enlaces", () => {
    expect(internalPath("/chat", "https://s.test")).toBe("/chat");
    expect(internalPath("https://s.test/chat?canal=1", "https://s.test")).toBe("/chat?canal=1");
    expect(internalPath("https://otro.test/x", "https://s.test")).toBeNull();
    expect(internalPath("//otro.test/x", "https://s.test")).toBeNull();
  });
});

describe("recibir todo al instante (SCP-82)", () => {
  const now = new Date(Date.UTC(2026, 11, 21, 15, 0));
  const all = normalizePrefs({ ...DEFAULT_PREFS, digestMinutes: EVERYTHING_INSTANT });
  it("lo que iba en resumen llega ya, y se respeta lo silenciado y las horas de silencio", () => {
    expect(all.digestMinutes).toBe(EVERYTHING_INSTANT);
    for (const k of ["COMMENT", "STATUS", "CREATED", "COMPLETED"] as const) expect(planDelivery(k, now, all, { recentAssigned: 0 }).tier, k).toBe("instant");
    expect(planDelivery("COMMENT", now, { ...all, muted: ["tickets"] }, { recentAssigned: 0 }).tier).toBe("silent");
    expect(planDelivery("COMMENT", now, { ...all, quietEnabled: true, quietStart: "00:00", quietEnd: "23:59" }, { recentAssigned: 0 })).toMatchObject({ tier: "pending", reason: "quiet" });
  });
});

describe("cuánto se guardan los avisos leídos (SCP-82)", () => {
  it("acepta las duraciones ofrecidas y, si llega otra cosa, usa la de siempre", () => {
    for (const d of KEEP_READ_OPTIONS) expect(normalizePrefs({ keepReadDays: d }).keepReadDays).toBe(d);
    for (const raro of [0, -1, 1, 9999, undefined, "7"]) expect(normalizePrefs({ keepReadDays: raro as never }).keepReadDays).toBe(DEFAULT_KEEP_READ_DAYS);
    expect(normalizePrefs(null).keepReadDays).toBe(DEFAULT_KEEP_READ_DAYS);
  });
  it("la duración por defecto se puede elegir, y lo no leído dura más que cualquier opción", () => {
    expect(KEEP_READ_OPTIONS).toContain(DEFAULT_KEEP_READ_DAYS);
    expect(Math.max(...KEEP_READ_OPTIONS)).toBeLessThan(KEEP_UNREAD_DAYS);
  });
});
