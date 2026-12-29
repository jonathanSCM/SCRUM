import { describe, expect, it } from "vitest";
import { receiptText, seenCountText, seenInfo, splitReceipts, type Receipt } from "./noticeSeen";

const r = (name: string, seenAt: string | null = null, openedAt: string | null = null): Receipt => ({ id: name.toLowerCase(), name, seenAt, openedAt });
const at = (h: number) => `2026-12-29T${String(h).padStart(2, "0")}:00:00.000Z`;

describe("quién vio un aviso", () => {
  it("separa a los que lo vieron, el más reciente primero, de los que faltan, por nombre", () => {
    const { seen, missing } = splitReceipts([r("Zoe"), r("Cesar", at(9)), r("Ivan", at(10)), r("Ángel")]);
    expect(seen.map((x) => x.name)).toEqual(["Ivan", "Cesar"]);
    expect(missing.map((x) => x.name)).toEqual(["Ángel", "Zoe"]);
  });
  it("abrir la tarea pesa más que haber visto el aviso, y su hora es la que ordena", () => {
    const cesar = r("Cesar", at(8), at(12));
    expect(receiptText(cesar)).toBe("Abrió la tarea");
    expect(receiptText(r("Ivan", at(10)))).toBe("Vio el aviso");
    expect(splitReceipts([r("Ivan", at(10)), cesar]).seen.map((x) => x.name)).toEqual(["Cesar", "Ivan"]);
  });
  it("cuenta en palabras", () => {
    expect([seenCountText(0, 3), seenCountText(2, 3), seenCountText(3, 3), seenCountText(1, 1)]).toEqual(["Nadie lo ha visto todavía", "Visto por 2 de 3", "Visto por los 3", "Visto"]);
  });
  it("para quien lo recibió dice si ya lo vio y no expone quién falta", () => {
    const list = [r("Cesar", at(9)), r("Ivan")];
    expect(seenInfo(list, "ivan")).toEqual({ total: 2, mine: false, people: [{ id: "cesar", name: "Cesar" }] });
    expect(seenInfo(list, "cesar").mine).toBe(true);
  });
});
