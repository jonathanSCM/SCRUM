import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { requireWorkspace } from "@/lib/session";
import { validateAuthorizeRequest, withParams } from "@/lib/mcpAuthorize";

export const metadata = { title: "Conectar asistente" };

// Pantalla de consentimiento: el asistente pide acceso a tu cuenta de SCRUM. Tú decides.
export default async function ConnectMcpPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const p = await searchParams;
  const session = await getServerSession(authOptions);
  const here = withParams("/conectar-mcp", { ...p });
  if (!session) redirect(`/login?callbackUrl=${encodeURIComponent(here)}`);
  const check = await validateAuthorizeRequest(p);
  if ("error" in check) {
    return <Shell><p className="text-sm text-danger">{check.error}</p></Shell>;
  }
  return (
    <Shell>
      <h1 className="font-display text-2xl font-extrabold text-ink">¿Conectar «{check.client.name}» a tu cuenta?</h1>
      <p className="mt-2 text-sm text-ink-soft">
        Podrá leer y editar los proyectos y tickets de tu equipo con tus mismos permisos: listar, ver, crear, mover y comentar. <span className="font-semibold">No puede borrar nada.</span> Puedes revocar esta conexión cuando quieras en Ajustes → Conectores MCP.
      </p>
      <form method="POST" action="/api/mcp/oauth/approve" className="mt-6 flex flex-wrap gap-2">
        {(["client_id", "redirect_uri", "code_challenge", "code_challenge_method", "state"] as const).map((k) => (
          p[k] ? <input key={k} type="hidden" name={k} value={p[k]} /> : null
        ))}
        <button name="decision" value="allow" className="btn-primary">Permitir</button>
        <button name="decision" value="deny" className="btn-ghost">Cancelar</button>
      </form>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto mt-16 w-full max-w-md px-4">
      <div className="surface-card p-6">{children}</div>
    </main>
  );
}
