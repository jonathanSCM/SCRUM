# Reuniones y presentaciones

## Herramientas MCP

| Herramienta | Uso |
| --- | --- |
| `listar_reuniones` | Consulta un rango de hasta 120 días. |
| `ver_reunion` | Consulta los detalles de una reunión. |
| `agendar_reunion` | Crea una reunión con fecha UTC, duración e invitados. |
| `actualizar_reunion` | Modifica o reprograma una reunión. |
| `cancelar_reunion` | Cancela una reunión o parte de su serie. |
| `ver_transcripciones` | Consulta las transcripciones disponibles. |
| `listar_presentaciones` | Lista carpetas, archivos y enlaces públicos. |
| `ver_presentacion` | Consulta los datos y el enlace de un archivo. |
| `crear_carpeta_presentaciones` | Crea una carpeta, vinculada opcionalmente a un proyecto. |
| `publicar_presentacion` | Sube un HTML codificado en base64. |
| `reemplazar_presentacion` | Reemplaza el HTML y conserva el enlace. |
| `configurar_presentacion` | Actualiza etiquetas, estado y textos de la vista previa. |
| `subir_imagen_vista_previa` | Sube una imagen social en base64. |

Para agendar, `startsAt` usa ISO 8601 en UTC. Si `everyone` es falso, indica `userIds`. La videollamada usa el enlace proporcionado en `meetUrl`.

Los HTML admiten hasta 10 MB por archivo y 50 MB por carpeta. Las imágenes admiten PNG, JPG y WebP de hasta 5 MB.

## Vista previa al compartir

En Presentaciones, abre **Configurar vista al compartir** en un archivo. Puedes editar el título, la descripción y la imagen. La imagen se ajusta a 1200 × 630 píxeles. **Usar imagen de SCRUM** restaura la imagen predeterminada al guardar.

Los enlaces públicos requieren que `PRESENTATIONS_HOST` indique el dominio de presentaciones. La respuesta HTML incluye metadatos Open Graph y Twitter Card. Cada imagen dispone de una URL versionada. Las plataformas que comparten enlaces pueden conservar su propia caché.

## Comprobación local

Ejecuta `npx prisma generate`, `npm run typecheck`, `npm test` y `npm run build`. El esquema agrega campos opcionales a las presentaciones existentes.
