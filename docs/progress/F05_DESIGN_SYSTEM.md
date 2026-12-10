# F05 — Design system
Base: main beb9a7078a98a4172925c44c676715bde6a3b133, CI 48453141137, PR #14 cerrado técnicamente.
## F05.01 — Tokens y temas (validado)
Paquete compartido `packages/ui/globals.css`: tokens semánticos de color, escala tipográfica/espacial, radios, altura mínima de controles, foco y estados. Tema sistema (preferencia del navegador), claro y oscuro explícitos; controles nativos con color-scheme; soporte de forced-colors.
Marca: AULENTIS azul o verde petróleo, pares de acción preauditados. No se aceptan colores/CSS arbitrarios ni se cambia el branding institucional persistente de F04; el selector de apariencia es una vista previa de demo temporal, no un cambio de tenant ni autorización. No se solicita ninguna fuente externa: Inter/Geist cuando estén instaladas, fuentes del sistema de respaldo; empaquetado de fuentes queda pendiente de decisión/licencia.
Contraste: pruebas de las declaraciones CSS reales en cinco combinaciones de tema/marca (4.5:1 texto normal, 3:1 controles/foco); correspondencia entre preferencia automática y explícita, contraste de navegación y aria-current. `node --test tests/design-tokens.test.mjs`: 7/7 local. CI 46/46 aprobado.
No acredita WCAG 2.2 AA integral ni AT-X08 todavía. Validación real de lector, teclado, formularios, layout responsive y panel HTML autenticado corresponden a siguientes bloques. El prototipo permanece sintético y sin permisos reales.
Rollback: revertir cambios de UI y documentación, sin migraciones ni cambios de sesión.
## Evidencia F05.01
SHA 11e40bc200f5a5968784233d7a951fb77fdaf937; CI 48454405736 y 48454430283, ambos 23/23.
## F05.02 — Componentes base (validado)
Exportaciones tipadas desde `@aulentis/ui/components`: Button (default/primary/danger, type=button por defecto), Field y SelectField (label asociado, id único, descripciones/error y disabled nativo), DataTable genérica (caption, encabezados y región de scroll enfocable), Notification, EmptyState, LoadingState, ErrorState, Navigation, Dialog y ConfirmAction.
El diálogo nativo modal usa Escape/cancelación, foco inicial en la acción segura y devolución de foco al disparador; confirmación explícita para reset de datos locales. Los componentes no sustituyen permisos de servidor. La ruta /design-system contiene datos ficticios para revisar los componentes, no una interfaz productiva.
Prueba de navegador real: `node tests/browser-ui.mjs` después de build; integrada al CI, usa Chrome y CDP de Node sin nueva librería. Comprueba interacción por teclado, deshabilitados, error y recuperación, selector, navegación, tabla vacía, diálogo y confirmación. TypeScript y CI 48/48 aprobados; SHA e669fb1409d474ef593ca87c8a853e7215e57f0b, CI 48455479979 / 48455486227.
React y tipos usan las versiones ya fijadas en el lockfile; no se agregan versiones nuevas. Patrones complejos de captura, recuperación, paginación, layout y revisión WCAG integral quedan en F05.03–06.
## F05.03 — Patrones de captura y datos (validado)
`@aulentis/ui/patterns`: CaptureForm agrupado por fieldsets y validadores inyectados, resumen y foco en el primer campo inválido, retención de valores en validación y fallo de guardado, bloqueo de doble envío y limpieza solo tras éxito. RecordsTable genérica con búsqueda insensible a acentos, filtros, orden estable por comparadores, paginación y estados excluyentes ready/loading/error, vacío diferenciado y reintento que conserva filtros.
La pantalla de aplicaciones usa validadores de dominio existentes (normalizeValue/normalizeRecord) sin duplicar reglas; exportación sigue incluyendo todos los registros de la aplicación, con aviso. Rechazar registro requiere confirmación explícita, sin borrar datos. Error de recuperación local no se confunde con carga permanente.
AT-F05.03: `node tests/browser-ui.mjs` prueba formulario agrupado, campo inválido enfocado, entrada retenida, fallo/reintento, filtros, orden, paginación, vacío, carga/error y escritura sintética en demo mediante validación de dominio. Catálogo compilado y prueba real local aprobada; CI de demo completa aprobado: c2e20759785df1df6a0901c396db457326c3e938, CI 48456458324 / 48456464890, 48/48. No hay dependencias ni cambios de API, permisos o migraciones.
## Siguiente
 F05.04 navegación; F05.05 i18n; F05.06 auditoría integral.

## F05.04 — Layout institucional (validado)
Shell servidor con navegación filtrada por rol/MFA, contexto real revalidado, búsqueda de módulos autorizados, breadcrumb, salto al contenido y CSS estático autorizado por hash CSP. Layout web responsive con búsqueda y breadcrumbs. Ningún permiso nuevo ni búsqueda de registros de otro campus. Pruebas HTTP en contexto real y visuales de la plantilla sintética a 360/768/1280.
## F05.05 — Localización (candidato de validación)
Catálogo y formateadores es-MX/en-US, moneda con código inequívoco, zonas IANA, pluralización, estado y controles reutilizables. Preferencia institucional del servidor gobierna el shell autenticado y preferencias; demo tiene selección local que no cambia los datos. Editores HTML históricos y mensajes de dominio traducidos; idioma de documento y errores de captura activos se reevalúan al cambiar idioma. CI del SHA candidato y revisión lingüística pendientes.
## F05.06 — Evidencia automatizada (candidato parcial)
Chrome CDP comprueba teclado, foco, estados, diálogos, árbol AX, reflow y genera capturas sintéticas en CI. Auditoría adicional de controles nombrados, landmarks, IDs únicos y capturas por pantalla; informe JSON reproducible. [Revisión manual](F05_ACCESSIBILITY.md) pendiente: inspección humana de capturas, lector de pantalla y acreditación AT-X08. No cerrar ni fusionar F05 hasta cumplir puertas y aceptación.

## Incremento de cierre F05.06
CI previo f4c0247, 50/50; F05.05 técnicamente validada. Se incorpora navegación móvil compacta, prueba de visibilidad mediante foco, reflow equivalente 200%, temas y capturas completas. Ver [acta candidata](F05_CLOSURE_CANDIDATE.md). Lector real y revisión manual de zoom siguen como puerta obligatoria.
