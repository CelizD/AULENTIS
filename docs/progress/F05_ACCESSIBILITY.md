# F05.06 — Auditoría de accesibilidad y evidencia visual

Estado: candidato automatizado; revisión manual obligatoria no acreditada. Alcance: demo ficticia y plantilla institucional sintética, no datos reales ni aprobación productiva.

## Evidencia reproducible

Ejecutar `pnpm build` y `node tests/browser-ui.mjs` con Chrome. CI publica `f05-visual-evidence`, que contiene capturas de las vistas esenciales a 360 y 1280 px y `accessibility-audit.json`. La prueba comprueba nombres accesibles expuestos, ausencia de identificadores duplicados y landmark principal; se suma a pruebas de foco, navegación, error, diálogo modal, contraste de tokens y reflow 360/768/1280. La prueba HTTP separada verifica permisos reales; el fixture visual no representa autenticación real.

## Revisión humana requerida (AT-X08)
| Caso | Procedimiento | Resultado esperado | Estado |
|---|---|---|---|
| Lector de pantalla | NVDA/Firefox o VoiceOver/Safari: recorrer navegación, landmarks, encabezados y formularios en ambos idiomas | Idioma correcto, nombre y estado comprensibles; mensajes de error anunciados | Pendiente |
| Teclado real | Tab/Shift+Tab, Escape, Enter; formulario inválido, recuperación y confirmación | Orden coherente, foco visible y retorno al disparador | Pendiente manual (regresión automática incluida) |
| Revisión visual | Inspeccionar capturas de cada vista, temas claro/oscuro y 360 px; zoom al 200% | Contenido legible y controles utilizables; sin recorte que impida completar la tarea | Pendiente |
| Contraste y señales | Revisar texto, estados, foco y marcas en todos los temas | Contraste objetivo y estados no dependientes solo de color | Pendiente manual (tokens automatizados) |
| Informe | Registrar navegador, lector, versión, incidencia, severidad y evidencia | Sin hallazgo crítico abierto, aceptación de ingeniería y propietario | Pendiente |

No confundir árbol AX con ejecución real de un lector; no declarar conformidad integral WCAG ni cierre formal hasta obtener evidencia humana, CI verde del SHA exacto y aceptación. Rollback: revertir commit de UI/pruebas sin afectar datos, sesiones ni migraciones.
