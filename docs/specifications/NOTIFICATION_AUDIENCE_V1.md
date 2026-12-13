# F10.01 — Eventos, audiencia y preferencias v1

RF-10.01 / AT-F10.01; BR-20/21. Base F09.06 PR #47 integrado. Candidato sandbox, sin aceptación institucional. **No se entrega ningún mensaje.**

## Catálogo cerrado y matriz de destinatarios

| Evento | Identificador de fuente | Condición exigida | Audiencia |
|---|---|---|---|
| `workflow.task_pending` | UUID de tarea | Última transición esperando esta tarea | Único responsable efectivo autorizado, incluido delegado o sustituto escalado según F09.05 |
| `workflow.run_finished` | UUID de run | Última transición completed, failed o cancelled | Solicitante activo con rol requester y revisión fijada por el run |
| `workflow.notification_requested` | UUID de job | Recibo interno notification_requested y job correspondiente delivered | Solicitante activo con rol requester y revisión fijada por el run |

La fuente se obtiene del almacenamiento tenant-scoped, no de un evento fabricado, una lista de destinatarios, un correo/especie de contacto ni un payload del cliente. La tarea debe ser actual; para su autorización se reutiliza `workflow_task_actor` de F09.05, incluyendo delegación exclusiva, vencimiento, escalamiento y revisión de membresía. Se excluyen iniciador y solicitante de una aprobación; más de un candidato efectivo se rechaza (fail closed). Una fuente inexistente, cruzada, errónea o no elegible devuelve 404; una fuente existente sin miembro autorizado o preferencia habilitada devuelve lista vacía. La audiencia nunca se amplía por una preferencia. La v1 solo cubre workflows institucionales sintéticos; no hay destinatarios de campus/departamento ni contratos de eventos de otros módulos.

## Preferencias

Canales cerrados `in_app` y `email`. Defaults de diseño sandbox: centro habilitado y correo deshabilitado para cada evento. Se pueden activar o desactivar de forma independiente; correo activado es solo preferencia, no consentimiento verificado, dirección ni envío autorizado. No hay excepciones obligatorias aprobadas, por lo que todos los eventos de F10.01 son optativos; los avisos IAM preexistentes quedan fuera. No SMS ni push, plantillas, horarios de silencio, outbox ni proveedor.

Migración 029: historial append-only, PK tenant/subject/event/canal/revisión, FKs compuestas, RLS forzada, grants acotados. Solo el sujeto autenticado MFA y miembro activo (admin, reviewer o requester) puede escribir con sesión y revisión coincidentes; ni siquiera admin puede cambiar las de otro sujeto. La revisión esperada empieza en 0 (default sin fila), actualizaciones transaccionales bajo lock tenant, carrera con un ganador; 409 STALE_PREFERENCE cuando no coincide. No se almacenan direcciones, cuerpos ni secretos de proveedor. La preferencia persiste para el mismo sujeto ante cambios de membresía, pero jamás sustituye la reautorización de audiencia. Retención y reglas institucionales por aprobar.

## Interfaces

Todas las rutas exigen servidor sintético, sesión activa MFA, POST con Origin exacto y binding de contexto.
- GET `/api/v1/notification-preferences`: catálogo v1 y seis preferencias efectivas propias.
- POST misma ruta: `{event,channel,enabled,expectedRevision}`; campos extra, evento/canal inválido o tipo incorrecto → 400. Sin subject/tenant aportado.
- POST `/api/v1/notification-audience`: solo admin MFA, `{event,sourceId}`; retorna `contractVersion:1,mode:"preview",event,sourceId,eventKey,recipients,effectsApplied:false`. Cada destinatario contiene sujeto interno, revisión de membresía, canal y revisión de preferencia. No contiene email, valores del formulario, texto de notificación ni sesión. Se deduplica sujeto/canal; la clave estable es evento + UUID fuente, con tenant implícito. No persiste ni encola un evento ni genera recibos de entrega. La clave para un futuro outbox deberá incluir tenant y destinatario/canal; resolver y reautorizar el estado y la preferencia antes de una entrega, incluso si cambian tras esta vista previa.
- GET/POST `/auth/notification-preferences`: formulario nativo escapado, controles propios, redirect tras escritura; navegación institucional sandbox. La gestión de plantillas/localización, bandeja, entregas y reglas horarias se implementará en bloques posteriores.

## Evidencia y reversión

`tests/notification-policy.test.mjs`, `apps/api/tests/notification-audience.integration.mjs`, `pnpm test:db`. Pruebas de preferencias, CAS, MFA, inyección de destinatario, ámbito cross-tenant, cambio de autoridad/delegación/escalamiento, suspensión, recibo interno válido versus marker o job no entregado, ausencia de efectos y guard SQL. Esta migración solo agrega tabla/función/trigger de preferencias; reversión segura desactiva endpoints mediante cambio compensatorio de código y conserva la migración 029 registrada y la historia, nunca borra preferencias ni elimina el archivo de una migración aplicada. F10.02/03/04/05/06, aprobación de eventos obligatorios, contactos verificados y aceptación institucional pendientes.
