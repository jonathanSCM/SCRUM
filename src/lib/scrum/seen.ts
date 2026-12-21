// Quién ha visto un ticket y cada uno de sus comentarios (código puro, SCP-84).

export type Viewer = { id: string; name: string; lastSeenAt: string };
type Person = { id: string; name: string };

const ms = (d: string | Date) => new Date(d).getTime();

// Un comentario cuenta como visto por quien abrió el ticket después de que se publicó. No se cuentan quien lo escribió
// ni quien está mirando (ya sabe que lo está viendo).
export function commentSeenBy(comment: { createdAt: string; author: { id: string } | null }, viewers: Viewer[], me: string): Viewer[] {
  return viewers.filter((v) => v.id !== me && v.id !== comment.author?.id && ms(v.lastSeenAt) >= ms(comment.createdAt));
}

// Personas que deberían conocer el ticket (encargado e involucrados) y no lo han abierto.
export function notOpenedBy(expected: Array<Person | null | undefined>, viewers: Viewer[], me: string): Person[] {
  const seen = new Set(viewers.map((v) => v.id));
  const out = new Map<string, Person>();
  for (const p of expected) if (p && p.id !== me && !seen.has(p.id)) out.set(p.id, { id: p.id, name: p.name });
  return [...out.values()];
}

// ¿Existía antes de que se registraran las visitas? Entonces que no haya visitas no significa que nadie lo viera.
export function olderThanTracking(createdAt: string, since: string | null): boolean {
  return !since || ms(createdAt) < ms(since);
}

// "Ana", "Ana y Luis", "Ana, Luis y 3 más"
export function namesText(people: Person[], max = 3): string {
  const names = people.map((p) => p.name);
  if (names.length <= 1) return names[0] ?? "";
  if (names.length > max) return `${names.slice(0, max - 1).join(", ")} y ${names.length - (max - 1)} más`;
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}
