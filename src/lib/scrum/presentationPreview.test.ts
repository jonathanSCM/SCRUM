import { describe, expect, it } from "vitest";
import { presentationUrl, previewImageUrl, withPresentationMetadata } from "../presentationPreview";

describe("vista previa de presentaciones", () => {
  it("genera enlaces cortos y largos", () => {
    expect(presentationUrl("presentaciones.example.com", "cliente", "demo", "Abc1234")).toBe("https://presentaciones.example.com/s/Abc1234");
    expect(presentationUrl("https://presentaciones.example.com/", "cliente", "demo")).toBe("https://presentaciones.example.com/cliente/demo");
    expect(presentationUrl(null, "cliente", "demo")).toBeNull();
  });
  it("versiona la imagen compartida", () => {
    expect(previewImageUrl("https://example.com/s/Abc1234", "1970-01-01T00:00:01Z")).toBe("https://example.com/s/Abc1234?preview=image&v=1000");
  });
  it("inserta metadatos sin alterar el contenido de la presentación", () => {
    const html = withPresentationMetadata("<!doctype html><html><head><title>Demo</title></head><body>Hola</body></html>", {
      title: 'A & "B"', description: "<Demo>", url: "https://example.com/s/Abc1234", image: "https://example.com/s/Abc1234?preview=image&v=0",
    });
    expect(html).toContain('property="og:title" content="A &amp; &quot;B&quot;"');
    expect(html).toContain('property="og:description" content="&lt;Demo&gt;"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain("<title>Demo</title>");
    expect(html).toContain("<body>Hola</body>");
  });
  it("agrega head si el HTML no tiene uno", () => {
    expect(withPresentationMetadata("<html><body>Demo</body></html>", { title: "Demo", description: "", url: "", image: "" })).toContain("<html><head>");
  });
});
