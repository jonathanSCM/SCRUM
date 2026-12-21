import "server-only";
import type { Browser } from "playwright-core";

// Captura automática de la vista previa de una presentación (1200×630).
// Seguridad: el HTML subido se abre en un navegador sin conexión. Solo se entrega el propio documento;
// cualquier otra petición (red, imágenes, fuentes, otros sitios) se corta.

export const PREVIEW_W = 1200;
export const PREVIEW_H = 630;
const DOC_URL = "http://localhost/presentacion.html";
const TIMEOUT_MS = 15000;

// Pura: ¿debe el navegador dejar pasar esta petición? Solo el propio documento y datos incrustados.
export function isAllowedRequest(url: string): boolean {
  if (url === DOC_URL) return true;
  return url.startsWith("data:") || url.startsWith("blob:") || url === "about:blank";
}

// Genera la vista previa y la guarda, salvo que la haya subido una persona a mano.
export function scheduleAutoPreview(fileId: string, html: Uint8Array): void {
  void (async () => {
    const { prisma } = await import("@/lib/prisma");
    const png = await renderPreviewPng(html);
    if (!png) return;
    await prisma.presFile.updateMany({
      where: { id: fileId, previewManual: false },
      data: { previewImage: new Uint8Array(png), previewUpdatedAt: new Date() },
    });
  })().catch(() => undefined);
}

let browserPromise: Promise<Browser> | undefined;
async function getBrowser(): Promise<Browser> {
  browserPromise ??= (async () => {
    const { chromium } = await import("playwright-core");
    return chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined,
      // El contenedor ya aísla el proceso; sin esto Chromium no arranca dentro de Docker.
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
    });
  })().catch((e) => { browserPromise = undefined; throw e; });
  return browserPromise;
}

// Una captura a la vez: el servidor no debe abrir muchos navegadores juntos.
let queue: Promise<unknown> = Promise.resolve();

export function renderPreviewPng(html: Uint8Array): Promise<Buffer | null> {
  const job = queue.then(() => renderOne(html), () => renderOne(html));
  queue = job.catch(() => undefined);
  return job;
}

async function renderOne(html: Uint8Array): Promise<Buffer | null> {
  let context;
  try {
    const browser = await getBrowser();
    context = await browser.newContext({
      viewport: { width: PREVIEW_W, height: PREVIEW_H },
      deviceScaleFactor: 1,
      offline: true,
      serviceWorkers: "block",
      javaScriptEnabled: true,
    });
    await context.route("**/*", (route) => {
      const url = route.request().url();
      if (url === DOC_URL) {
        return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: Buffer.from(html) });
      }
      return isAllowedRequest(url) ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    await page.goto(DOC_URL, { waitUntil: "load", timeout: TIMEOUT_MS });
    await page.waitForTimeout(1200); // deja terminar la primera animación de entrada
    return await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: PREVIEW_W, height: PREVIEW_H } });
  } catch {
    return null; // si falla, la presentación se queda sin captura automática y no rompe la subida
  } finally {
    await context?.close().catch(() => undefined);
  }
}
