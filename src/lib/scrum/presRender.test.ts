import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { isAllowedRequest, renderPreviewPng, PREVIEW_W, PREVIEW_H } from "@/lib/presRender";

describe("vista previa automática: qué puede pedir el navegador", () => {
  it("bloquea red, otros sitios e imágenes externas", () => {
    expect(isAllowedRequest("https://fonts.googleapis.com/css2?family=Lato")).toBe(false);
    expect(isAllowedRequest("http://10.100.0.1:8000/")).toBe(false);
    expect(isAllowedRequest("https://evil.example/x.js")).toBe(false);
  });
  it("deja pasar datos incrustados y el propio documento", () => {
    expect(isAllowedRequest("data:image/png;base64,AAAA")).toBe(true);
    expect(isAllowedRequest("http://localhost/presentacion.html")).toBe(true);
  });
});

describe("renderPreviewPng", () => {
  const html = (body: string) => new TextEncoder().encode(`<!doctype html><html><body style="margin:0;background:#17142b;color:#fff"><h1>${body}</h1><img src="https://example.com/x.png"></body></html>`);
  it.skipIf(!process.env.CHROMIUM_PATH)("genera un PNG de 1200×630 sin salir a la red", async () => {
    const png = await renderPreviewPng(html("Prueba"));
    expect(png).not.toBeNull();
    expect(png!.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    const w = png!.readUInt32BE(16), h = png!.readUInt32BE(20);
    expect([w, h]).toEqual([PREVIEW_W, PREVIEW_H]);
  }, 60000);
});
