# F10.02 — Contrato de plantillas de notificación v1

**Alcance:** sandbox sintético; RF-10.02 / AT-F10.02. Continúa el catálogo cerrado de [F10.01](NOTIFICATION_AUDIENCE_V1.md). No entrega, outbox, resolución real de variables, proveedor, direcciones, enlaces de recursos ni aceptación institucional.

## Catálogo, localización y revisiones

Cada institución tiene 12 combinaciones independientes: 3 eventos × 2 canales (`in_app`, `email`) × 2 locales explícitos (`es-MX`, `en-US`). La revisión cero es un fixture inmutable del contrato v1, disponible aunque no haya override; no existe fallback silencioso entre idiomas. El contenido por canal puede divergir. Una traducción institucional no se traduce automáticamente ni afecta los otros canales/locales. Español e inglés son una decisión técnica del sandbox, por validar con las instituciones antes de usar datos reales.

| Evento | Variables en asunto y cuerpo | Escenarios de preview |
|---|---|---|
| workflow.task_pending | event_label, task_kind | task, approval |
| workflow.run_finished | event_label, run_status | completed, failed, cancelled |
| workflow.notification_requested | event_label | requested |

Sintaxis exacta `{{variable}}`. El interpolador solo usa las etiquetas estáticas traducidas del catálogo y valores de los escenarios enumerados; desconoce cualquier identidad, payload, dirección, token, dato académico/financiero o URL. No permite expresiones, funciones, propiedades, macros, variables desconocidas o llaves sueltas. Se conserva la revisión 0 para reproducibilidad: no modificar sus textos o etiquetas sin versionar el contrato futuro.

## Render seguro

Asunto de una línea de hasta 120 puntos de código; cuerpo hasta 1200, LF permitido. El servicio prohíbe texto vacío, controles Unicode y formato invisible, markup literal `<`/`>`, esquemas/URLs evidentes y direcciones de correo. El resultado tiene límites de 240/2400 puntos de código; cada escenario se valida antes de guardar. HTML generado exclusivamente como párrafo con escapes de ampersand, entidades y comillas y saltos de línea fijos; ningún atributo, enlace, script, estilo ni HTML controlado por usuario. La detección de URL textual no constituye un detector universal de dominios: cualquier futuro adaptador debe evitar autoenlaces, aplicar autorización de destino y volver a validar el contrato y datos. El editor HTML normaliza CRLF del textarea a LF, no cambia el asunto. Sin efectos al previsualizar.

## API v1 y editor

Solo servidor con synthetic=true; admin activo MFA, tenant de sesión, no campo de institución suministrado por cliente. POST requiere origen autorizado, JSON exacto y `x-context-binding` vigente (formulario nativo usa campo oculto equivalente).

- GET /api/v1/notification-templates: catálogo actual de 12 combinaciones, revisiones, variables y escenarios permitidos.
- GET /api/v1/notification-templates/:event/:channel/:locale/:revision: versión exacta; 404 sin fila de ese tenant, revisión 0 siempre disponible.
- POST /api/v1/notification-templates/preview: event, channel, locale, subject, body, scenario → contractVersion, mode=preview, effectsApplied=false, scope, scenario, subject, text y html.
- POST /api/v1/notification-templates: event, channel, locale, subject, body, expectedRevision → revisión nueva; conflicto 409 STALE_TEMPLATE; formato/variables inválidos 400 INVALID_NOTIFICATION_TEMPLATE.
- /auth/notification-templates: catálogo, editor por combinación, vista previa sintética, guardar y navegar hacia revisiones históricas de solo lectura.

## Persistencia y reversión

Migración 030 aditiva, tabla `notification_templates` PK compuesta tenant/event/canal/locale/revisión. FK compuesta a miembro y sesión; RLS forzada y privilegios runtime solo SELECT/INSERT. Store comprueba MFA, actor y membership revision, lock transaccional tenant, CAS y validación de escenarios. Guard DB comprueba sesión vigente de admin, secuencia y gramática/controles/markup básicos; validación Unicode y límites de expansión completos en servicio/renderer, incluyendo al consumir en el futuro. No UPDATE/DELETE runtime ni concesión a lector/onboarding. El historial guarda actor y sesión de forma interna, no son parte de la respuesta API. No se borran versiones; para volver a un texto anterior, copiarlo a una nueva versión con CAS. Para deshabilitar, apagar sandbox/revertir la superficie de aplicación conservando 030 y datos; no ejecutar DROP destructivo. El CI prueba upgrade desde 029 con preferencias pobladas y reaplicación no-op.

## Aceptación técnica

Unitarias de renderer y fixtures; integración HTTP/DB para permisos, RLS, CAS, inmutabilidad, validación de entrada, preview sin escritura, editor y migración. Ver [evidencia de progreso](../progress/F10_NOTIFICATIONS.md). Validación real de traducciones, datos y entregas, retención, accesibilidad de navegador y aceptación institucional siguen pendientes.
