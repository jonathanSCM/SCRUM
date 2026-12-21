import { describe, expect, it } from "vitest";
import { commentSeenBy, namesText, notOpenedBy, olderThanTracking, type Viewer } from "./seen";
import { isAllowedForToken } from "../aiAccess";

const at = (min: number) => new Date(Date.UTC(2026, 11, 21, 12, min)).toISOString();
const viewer = (id: string, min: number): Viewer => ({ id, name: id.toUpperCase(), lastSeenAt: at(min) });

describe("visto en los tickets (SCP-84)", () => {
  it("un comentario lo vio quien abrió el ticket después de publicarse, sin contar al autor ni a quien mira", () => {
    const viewers = [viewer("ana", 10), viewer("luis", 4), viewer("yo", 12), viewer("autor", 12)];
    expect(commentSeenBy({ createdAt: at(5), author: { id: "autor" } }, viewers, "yo").map((v) => v.id)).toEqual(["ana"]);
    expect(commentSeenBy({ createdAt: at(5), author: null }, viewers, "yo").map((v) => v.id)).toEqual(["ana", "autor"]);
  });
  it("dice a quién le falta abrirlo, sin repetir", () => {
    const ana = { id: "ana", name: "Ana" }, luis = { id: "luis", name: "Luis" }, yo = { id: "yo", name: "Yo" };
    expect(notOpenedBy([ana, luis, luis, yo, null], [viewer("ana", 1)], "yo")).toEqual([luis]);
  });
  it("no afirma nada de lo anterior a que se registraran las visitas", () => {
    expect(olderThanTracking(at(1), at(5))).toBe(true);
    expect(olderThanTracking(at(6), at(5))).toBe(false);
    expect(olderThanTracking(at(6), null)).toBe(true);
  });
  it("resume los nombres", () => {
    const p = ["Ana", "Luis", "Eva", "Memo"].map((name) => ({ id: name, name }));
    expect([0, 1, 2, 3, 4].map((n) => namesText(p.slice(0, n)))).toEqual(["", "Ana", "Ana y Luis", "Ana, Luis y Eva", "Ana, Luis y 2 más"]);
  });
  it("un token IA no puede marcar un ticket como visto", () => {
    expect(isAllowedForToken("POST", "/api/issues/abc/seen")).toBe(false);
  });
});
