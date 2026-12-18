import { describe, expect, it } from "vitest";
import { toolByName, TOOLS } from "../mcp";

describe("operaciones MCP de reuniones y presentaciones", () => {
  it("no repite nombres", () => {
    expect(new Set(TOOLS.map((tool) => tool.name)).size).toBe(TOOLS.length);
  });
  it("agenda, consulta y cancela reuniones", () => {
    expect(toolByName("agendar_reunion")?.build({ title: "Daily", startsAt: "2026-12-19T15:00:00Z", userIds: ["u1"], everyone: false })).toEqual({
      method: "POST", path: "/api/meetings", body: { title: "Daily", startsAt: "2026-12-19T15:00:00Z", userIds: ["u1"], everyone: false },
    });
    expect(toolByName("ver_reunion")?.build({ meetingId: "m1" })).toEqual({ method: "GET", path: "/api/meetings/m1" });
    expect(toolByName("cancelar_reunion")?.build({ meetingId: "m1", scope: "one" })).toEqual({ method: "PATCH", path: "/api/meetings/m1", body: { canceled: true, scope: "one" } });
    expect(toolByName("actualizar_reunion")?.build({ meetingId: "m1", durationMin: 30 })).toEqual({ method: "PATCH", path: "/api/meetings/m1", body: { durationMin: 30 } });
  });
  it("publica y reemplaza HTML con el archivo indicado", () => {
    const args = { folderId: "f1", filename: "demo.html", base64: "PGh0bWw+PC9odG1sPg==" };
    expect(toolByName("publicar_presentacion")?.build(args)).toEqual({
      method: "POST", path: "/api/presentations/folders/f1/files", file: { filename: args.filename, mimeType: "text/html", base64: args.base64 },
    });
    expect(toolByName("reemplazar_presentacion")?.build({ ...args, fileId: "p1" }).path).toBe("/api/presentations/files/p1/replace");
    expect(toolByName("configurar_presentacion")?.build({ fileId: "p1", previewTitle: "Demo" }).body).toEqual({ previewTitle: "Demo" });
    expect(toolByName("subir_imagen_vista_previa")?.build({ ...args, fileId: "p1" }).path).toBe("/api/presentations/files/p1/preview");
  });
});
