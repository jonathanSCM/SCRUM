import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { publicPresentationResponse } from "../presPresentationResponse";

const row = {
  data: new TextEncoder().encode("<html><head><title>Demo</title></head><body>Hola</body></html>"),
  active: true, title: "Demo", slug: "demo", shortCode: "Abc1234",
  previewTitle: "Título compartido", previewDescription: "Descripción",
  previewImage: null, previewUpdatedAt: null, folder: { active: true, slug: "cliente" },
};

describe("respuesta pública de presentaciones", () => {
  it("incluye metadatos y una imagen PNG de 1200 × 630", async () => {
    vi.stubEnv("PRESENTATIONS_HOST", "presentaciones.example.com");
    try {
      const html = await publicPresentationResponse(new Request("https://presentaciones.example.com/s/Abc1234"), row);
      expect(await html.text()).toContain('property="og:title" content="Título compartido"');
      const image = await publicPresentationResponse(new Request("https://presentaciones.example.com/s/Abc1234?preview=image"), row);
      expect(image.headers.get("content-type")).toBe("image/png");
      const meta = await sharp(Buffer.from(await image.arrayBuffer())).metadata();
      expect([meta.width, meta.height]).toEqual([1200, 630]);
    } finally { vi.unstubAllEnvs(); }
  });
  it("no entrega la imagen de enlaces desactivados", async () => {
    const response = await publicPresentationResponse(new Request("https://presentaciones.example.com/s/Abc1234?preview=image"), { ...row, active: false });
    expect(response.status).toBe(410);
  });
});
