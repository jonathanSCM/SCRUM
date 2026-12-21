import { randomBytes } from "crypto";
// Presentaciones: lógica pura (sin base de datos), usada por las rutas y las pruebas.

export const PRES_FILE_MAX_BYTES = 10 * 1024 * 1024; // por archivo
export const PRES_FOLDER_MAX_BYTES = 50 * 1024 * 1024; // suma de una carpeta

// "Cliente X: Propuesta 2026!" -> "cliente-x-propuesta-2026". Nunca vacío.
export function slugify(input: string, fallback = "item"): string {
  const s = input
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return s || fallback;
}

// Un slug único dentro de un conjunto: "demo", "demo-2", "demo-3"…
export function uniqueSlug(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) {
    const candidate = `${base}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
}

// Un HTML de verdad: no vacío, con texto o etiquetas HTML. Acepta .html/.htm.
export function validatePresentationFile(filename: string, size: number, bytes: Uint8Array): string | null {
  if (!/\.html?$/i.test(filename)) return "Solo se aceptan archivos .html";
  if (size === 0 || bytes.byteLength === 0) return "El archivo está vacío";
  if (size > PRES_FILE_MAX_BYTES) return `El archivo supera el máximo de ${PRES_FILE_MAX_BYTES / (1024 * 1024)} MB`;
  const head = new TextDecoder().decode(bytes.subarray(0, 2048)).toLowerCase();
  if (!/<(!doctype|html|head|body|div|section|main|h1|h2|p|style|script|meta|title)\b/.test(head)) return "No parece un archivo HTML";
  return null;
}

export function folderSizeAfter(currentBytes: number, addBytes: number): string | null {
  if (currentBytes + addBytes > PRES_FOLDER_MAX_BYTES) return `La carpeta supera el máximo de ${PRES_FOLDER_MAX_BYTES / (1024 * 1024)} MB`;
  return null;
}

// Título a partir del nombre: "propuesta_cliente-x.html" -> "propuesta cliente x".
export function titleFromFilename(filename: string): string {
  return filename.replace(/\.html?$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim() || "Presentación";
}

// ¿Es el host del subdominio de presentaciones? Sin PRESENTATIONS_HOST configurado, nunca.
export function isPresentationsHost(host: string | null | undefined, configured: string | undefined): boolean {
  if (!host || !configured) return false;
  const clean = (h: string) => h.toLowerCase().replace(/:\d+$/, "").trim();
  return clean(host) === clean(configured);
}

// Ruta pública: /carpeta/archivo (o /carpeta/archivo/). Devuelve null si no encaja.
export function parsePublicPath(pathname: string): { folder: string; file: string } | null {
  const m = /^\/([a-z0-9-]{1,80})\/([a-z0-9-]{1,80})\/?$/.exec(pathname);
  return m ? { folder: m[1], file: m[2] } : null;
}

// Cabeceras de seguridad para servir HTML subido por el equipo.
// El HTML corre en el subdominio, aparte del Scrum: no ve la sesión del Scrum.
export const PRES_HEADERS: Record<string, string> = {
  "Content-Type": "text/html; charset=utf-8",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "public, max-age=300",
  // Solo lectura y sin conexión: el deck no puede pedir nada a internet (ni fetch, ni fuentes, ni imágenes externas).
  "Content-Security-Policy":
    "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'self' data: blob:; style-src 'unsafe-inline' 'self' data:; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; connect-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors *",
};

// Etiquetas: "Cliente, 2026 ,demo" -> ["cliente","2026","demo"]. Sin repetidas, máximo 10, cada una de hasta 30 caracteres.
export function normalizeTags(input: string[] | string): string[] {
  const raw = Array.isArray(input) ? input : input.split(",");
  const out: string[] = [];
  for (const t of raw) {
    const clean = t.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 30);
    if (clean && !out.includes(clean)) out.push(clean);
    if (out.length >= 10) break;
  }
  return out;
}

export function tagsToString(tags: string[]): string {
  return normalizeTags(tags).join(",");
}

export function tagsFromString(s: string): string[] {
  return s ? s.split(",").filter(Boolean) : [];
}

// Código corto para el enlace público (/s/{código}). 7 caracteres alfanuméricos.
const SHORT_ALPHABET = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newShortCode(): string {
  const bytes = randomBytes(7);
  let out = "";
  for (const b of bytes) out += SHORT_ALPHABET[b % SHORT_ALPHABET.length];
  return out;
}
export const SHORT_CODE_RE = /^[A-Za-z0-9]{7}$/;
