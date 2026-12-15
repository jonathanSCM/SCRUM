import { getBaseUrl } from "@/lib/baseUrl";
import { NextResponse } from "next/server";
import { PROTOCOL_VERSION, SERVER_INFO, TOOLS, toolByName } from "@/lib/mcp";
import { apiUser } from "@/lib/session";

// Endpoint MCP (transporte HTTP, JSON-RPC). Requiere un token IA en "Authorization: Bearer …".
type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: any };

function ok(id: Rpc["id"], result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}
function fail(id: Rpc["id"], code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

async function callTool(req: Request, name: string, args: Record<string, any>) {
  const tool = toolByName(name);
  if (!tool) return { isError: true, text: `No existe la herramienta «${name}».` };
  const call = tool.build(args ?? {});
  // Archivo a subir: se manda como multipart (campo "file"), igual que desde la web.
  let body: BodyInit | undefined;
  let jsonHeader = false;
  if (call.file) {
    const bytes = Buffer.from(call.file.base64, "base64");
    const form = new FormData();
    form.append("file", new File([bytes], call.file.filename, { type: call.file.mimeType }));
    body = form;
  } else if (call.body) {
    body = JSON.stringify(call.body);
    jsonHeader = true;
  }
  // Llamada dentro del mismo servidor (no por el dominio público: desde dentro del contenedor, ese camino puede fallar o demorar).
  const base = `http://127.0.0.1:${process.env.PORT || "3000"}`;
  // Se reenvía el mismo token: la ruta destino aplica sus permisos (y la lista cerrada de tokens IA).
  let res: Response;
  try {
    res = await fetch(new URL(call.path, base), {
      method: call.method,
      headers: { Authorization: req.headers.get("authorization") ?? "", Host: new URL(req.url).host, ...(jsonHeader ? { "Content-Type": "application/json" } : {}) },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return { isError: true, text: timeout ? "SCRUM tardó demasiado en responder. Reintenta en un momento." : "No se pudo llamar a SCRUM desde el servidor." };
  }
  if (!res.ok) return { isError: true, text: `Error ${res.status}: ${(await res.text()).slice(0, 500)}` };
  // Archivos (no JSON ni texto): se devuelven en base64 con su nombre y tipo.
  const type = res.headers.get("content-type") ?? "";
  if (!/^(application\/json|text\/)/.test(type)) {
    const bytes = Buffer.from(await res.arrayBuffer());
    const disp = res.headers.get("content-disposition") ?? "";
    const filename = decodeURIComponent((disp.match(/filename\*=UTF-8''([^;]+)/)?.[1] ?? "archivo").replace(/"/g, ""));
    return { isError: false, text: JSON.stringify({ filename, mimeType: type, size: bytes.length, base64: bytes.toString("base64") }) };
  }
  const text = await res.text();
  return { isError: false, text: text || "{}" };
}

export async function POST(req: Request) {
  // Valida el token (mismo criterio que el resto de la API); las herramientas reenvían ese mismo token.
  // Sin token válido: 401 indicando dónde está la autorización (OAuth para asistentes que lo piden).
  const challenge = `Bearer resource_metadata="${getBaseUrl()}/.well-known/oauth-protected-resource"`;
  const authz = req.headers.get("authorization");
  if (!authz || !/^bearer\s/i.test(authz)) {
    return NextResponse.json(fail(null, -32001, "Falta el token (Authorization: Bearer …)"), { status: 401, headers: { "WWW-Authenticate": challenge } });
  }
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) {
    auth.error.headers.set("WWW-Authenticate", challenge);
    return auth.error;
  }
  const body = (await req.json().catch(() => null)) as Rpc | Rpc[] | null;
  if (!body) return NextResponse.json(fail(null, -32700, "JSON inválido"), { status: 400 });
  const messages = Array.isArray(body) ? body : [body];
  const replies: unknown[] = [];

  for (const m of messages) {
    // Notificaciones (sin id) no tienen respuesta.
    if (m.id === undefined) continue;
    switch (m.method) {
      case "initialize":
        replies.push(ok(m.id, { protocolVersion: PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: SERVER_INFO }));
        break;
      case "ping":
        replies.push(ok(m.id, {}));
        break;
      case "tools/list":
        replies.push(ok(m.id, { tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })) }));
        break;
      case "tools/call": {
        const r = await callTool(req, String(m.params?.name ?? ""), m.params?.arguments ?? {});
        replies.push(ok(m.id, { content: [{ type: "text", text: r.text }], isError: r.isError }));
        break;
      }
      default:
        replies.push(fail(m.id, -32601, `Método no soportado: ${m.method ?? ""}`));
    }
  }
  if (replies.length === 0) return new Response(null, { status: 202 });
  return NextResponse.json(Array.isArray(body) ? replies : replies[0]);
}

// Sin flujo en vivo: el cliente usa solo POST.
export async function GET() {
  return NextResponse.json(fail(null, -32000, "Usa POST"), { status: 405 });
}
