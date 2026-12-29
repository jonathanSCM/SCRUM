// Quién vio un aviso y quién abrió la tarea (código puro).

export type Receipt = { id: string; name: string; seenAt: string | null; openedAt: string | null };
export type SeenInfo = { total: number; mine: boolean; people: Array<{ id: string; name: string }> };

const ms = (d: string | null) => (d ? new Date(d).getTime() : 0);
export const receiptTime = (r: Receipt): string | null => r.openedAt ?? r.seenAt;

// Los que ya lo vieron, el más reciente primero, y los que faltan, por nombre.
export function splitReceipts(list: Receipt[]): { seen: Receipt[]; missing: Receipt[] } {
  return {
    seen: list.filter((r) => receiptTime(r)).sort((a, b) => ms(receiptTime(b)) - ms(receiptTime(a))),
    missing: list.filter((r) => !receiptTime(r)).sort((a, b) => a.name.localeCompare(b.name, "es")),
  };
}

// Abrir la tarea dice más que ver el aviso: si pasó lo primero, es lo que se muestra.
export const receiptText = (r: Receipt): string => (r.openedAt ? "Abrió la tarea" : "Vio el aviso");

export function seenCountText(seen: number, total: number): string {
  if (seen === 0) return "Nadie lo ha visto todavía";
  if (seen >= total) return total === 1 ? "Visto" : `Visto por los ${total}`;
  return `Visto por ${seen} de ${total}`;
}

// Lo que ve quien recibió el aviso. En una copia que juntó varios envíos cuenta el más nuevo, que es el que se lee.
export function seenInfo(receipts: Receipt[], me: string): SeenInfo {
  const { seen } = splitReceipts(receipts);
  return { total: receipts.length, mine: seen.some((r) => r.id === me), people: seen.map(({ id, name }) => ({ id, name })) };
}
