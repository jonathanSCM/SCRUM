import { NextResponse, type NextRequest } from "next/server";
import { isAllowedForToken, isDeletableByToken } from "@/lib/aiAccess";
import { isPresentationsHost, parsePublicPath } from "@/lib/presentations";

// Las peticiones con "Authorization: Bearer …" (tokens IA) solo pasan por las rutas
// de la lista cerrada de src/lib/aiAccess.ts. Las de navegador (cookie de sesión) no se tocan.
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // Subdominio de presentaciones: solo sirve /carpeta/archivo; nada del Scrum.
  if (isPresentationsHost(req.headers.get("host"), process.env.PRESENTATIONS_HOST)) {
    const short = /^\/s\/([A-Za-z0-9]{7})\/?$/.exec(pathname);
    if (short) return NextResponse.rewrite(new URL(`/pres-s/${short[1]}${req.nextUrl.search}`, req.url));
    const parsed = parsePublicPath(pathname);
    if (!parsed) return new NextResponse("No encontrado", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    return NextResponse.rewrite(new URL(`/pres-serve/${parsed.folder}/${parsed.file}${req.nextUrl.search}`, req.url));
  }
  // La ruta interna de presentaciones no se usa desde el Scrum.
  if (pathname.startsWith("/pres-serve/") || pathname.startsWith("/pres-s/")) return new NextResponse("No encontrado", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  // Las tareas programadas (cron) se validan con su propio secreto dentro de la ruta.
  if (req.nextUrl.pathname.startsWith("/api/cron/")) return NextResponse.next();
  const authz = req.headers.get("authorization");
  if (!authz || !/^bearer\s/i.test(authz)) return NextResponse.next();

  if (!isAllowedForToken(req.method, pathname) && !isDeletableByToken(req.method, pathname)) {
    return NextResponse.json({ error: "Esta acción no está permitida con un token IA." }, { status: 403 });
  }
  // Se pasa la ruta al servidor para el registro privado del token (se pisa cualquier valor que venga de afuera).
  const headers = new Headers(req.headers);
  headers.set("x-token-route", `${req.method} ${pathname}`);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
