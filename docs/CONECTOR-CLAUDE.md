# Conectar SCRUM ProShop a Claude (conector MCP)

Con este conector, Claude puede leer y editar proyectos y tickets del Scrum: listar proyectos, ver tickets, crear proyectos y tickets, mover tickets de estado y comentar. No puede borrar nada.

Cada persona usa **su propio token**. Así, lo que haga Claude queda a nombre de quien lo conectó, y se puede revocar sin afectar a nadie más.

## 1. Crear un token en SCRUM

1. Entra a **SCRUM ProShop** → **Ajustes** → **Tokens**.
2. Crea un token nuevo con un nombre claro, por ejemplo `Claude conector`.
3. **Deja desactivado** «permitir borrar».
4. Copia el token. **Solo se muestra una vez.**

> No pegues el token en ningún chat. Pégalo únicamente en el formulario del conector (paso 2).

## 2. Agregar el conector en Claude

1. En Claude, abre **Plugins**.
2. Elige **Add custom connector** (agregar conector personalizado).
3. Completa:
   - **URL del servidor:** `https://scrum.proshop.lat/api/mcp`
   - **Autenticación:** Bearer (token). Pega aquí el token del paso 1.
4. Guarda. Claude debería mostrar las herramientas del Scrum.

## 3. Probarlo

Pídele a Claude algo como:

- «Lista mis proyectos del Scrum.»
- «Muéstrame el ticket PRO-12.»
- «Crea un ticket en el proyecto PRO con el título “Revisar login”.»

## Herramientas disponibles

| Herramienta | Qué hace |
|---|---|
| `listar_proyectos` | Lista los proyectos del equipo |
| `ver_proyecto` | Detalle de un proyecto con sus tickets |
| `ver_ticket` | Detalle de un ticket por su clave (ej. PRO-12) |
| `crear_proyecto` | Crea un proyecto |
| `crear_ticket` | Crea un ticket en un proyecto |
| `actualizar_ticket` | Cambia título, descripción, tipo, prioridad o puntos |
| `mover_ticket` | Cambia el estado (y opcionalmente el sprint) |
| `comentar_ticket` | Agrega un comentario |

## Problemas frecuentes

- **Claude dice que no tiene acceso o da error 401:** el token está mal copiado, o fue revocado. Crea uno nuevo en Ajustes → Tokens y actualiza el conector.
- **Error 403 al intentar algo:** el token no tiene permiso para esa acción. Los permisos son los mismos que los de la API del Scrum.
- **No aparecen las herramientas:** revisa la URL (debe terminar en `/api/mcp`) y que la autenticación sea Bearer.

## Revocar el acceso

Si ya no quieres que Claude use el Scrum, ve a **Ajustes → Tokens** y revoca el token `Claude conector`. El conector deja de funcionar de inmediato.
