import { describe, expect, it } from "vitest";
import { folderSizeAfter, isPresentationsHost, parsePublicPath, PRES_FILE_MAX_BYTES, slugify, titleFromFilename, uniqueSlug, validatePresentationFile } from "../presentations";

const enc = (s: string) => new TextEncoder().encode(s);

describe("presentaciones", () => {
  it("slugify", () => {
    expect(slugify("Cliente X: Propuesta 2026!")).toBe("cliente-x-propuesta-2026");
    expect(slugify("Ñandú & Café")).toBe("nandu-cafe");
    expect(slugify("!!!")).toBe("item");
  });
  it("uniqueSlug", () => {
    expect(uniqueSlug("demo", new Set())).toBe("demo");
    expect(uniqueSlug("demo", new Set(["demo", "demo-2"]))).toBe("demo-3");
  });
  it("valida el archivo", () => {
    const html = enc("<!doctype html><html><body>hola</body></html>");
    expect(validatePresentationFile("x.html", html.byteLength, html)).toBeNull();
    expect(validatePresentationFile("x.txt", html.byteLength, html)).toMatch(/\.html/);
    expect(validatePresentationFile("x.html", 0, new Uint8Array())).toMatch(/vacío/);
    expect(validatePresentationFile("x.html", 5, enc("hola!"))).toMatch(/parece/);
    expect(validatePresentationFile("x.html", PRES_FILE_MAX_BYTES + 1, html)).toMatch(/supera/);
  });
  it("límite de carpeta", () => {
    expect(folderSizeAfter(49 * 1024 * 1024, 1024)).toBeNull();
    expect(folderSizeAfter(50 * 1024 * 1024, 1)).toMatch(/supera/);
  });
  it("título desde el nombre", () => {
    expect(titleFromFilename("propuesta_cliente-x.html")).toBe("propuesta cliente x");
  });
  it("detecta el subdominio", () => {
    expect(isPresentationsHost("presentaciones.ejemplo.com", "presentaciones.ejemplo.com")).toBe(true);
    expect(isPresentationsHost("presentaciones.ejemplo.com:443", "presentaciones.ejemplo.com")).toBe(true);
    expect(isPresentationsHost("scrum.ejemplo.com", "presentaciones.ejemplo.com")).toBe(false);
    expect(isPresentationsHost("presentaciones.ejemplo.com", undefined)).toBe(false);
  });
  it("parsea la ruta pública", () => {
    expect(parsePublicPath("/cliente-x/propuesta/")).toEqual({ folder: "cliente-x", file: "propuesta" });
    expect(parsePublicPath("/cliente-x")).toBeNull();
    expect(parsePublicPath("/api/x/y")).toBeNull(); // tres niveles no
  });
});

import { normalizeTags, tagsFromString, tagsToString } from "../presentations";
describe("etiquetas", () => {
  it("normaliza", () => {
    expect(normalizeTags(" Cliente, 2026 ,,CLIENTE, demo ")).toEqual(["cliente", "2026", "demo"]);
    expect(normalizeTags(Array.from({ length: 15 }, (_, i) => `t${i}`))).toHaveLength(10);
    expect(normalizeTags(["x".repeat(50)])[0]).toHaveLength(30);
  });
  it("ida y vuelta", () => {
    expect(tagsFromString(tagsToString(["a", "b c"]))).toEqual(["a", "b c"]);
    expect(tagsFromString("")).toEqual([]);
  });
});
