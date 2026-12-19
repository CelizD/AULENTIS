# F10.03 — Outbox y worker de notificaciones v1

**RF-10.03 / AT-F10.03. Sandbox sintético, sin proveedor externo.** Continúa F10.01 y F10.02, no sustituye las autorizaciones de F09.

## Captura transaccional y planificación

Migración 031 aditiva. Triggers en el journal F09 capturan solo nuevas transiciones `waiting_task` (tarea), terminales (ejecución), y transición a `delivered` de la acción interna `notification_requested`. Captura y cambio de origen comparten transacción; rollback cancela ambos. La clave compuesta (institución, evento, source_id) evita duplicar el evento. No backfill ni envíos de eventos históricos al instalar.

`notification_outbox` conserva hechos y resultado de planificación (PLANNED, NO_AUDIENCE, AMBIGUOUS_AUDIENCE). Cada tick planifica como máximo un evento bajo lock tenant 80402. Reutiliza la audiencia autorizada F10.01; si ya no hay destinatario habilitado, suprime la planificación en vez de resucitar un evento. En caso de ambigüedad no entrega. El cambio de `planned_at` y creación de entregas ocurre atómicamente. Se fija revisión de miembro, preferencia, plantilla y locale (configuración institucional, es-MX por defecto) al planificar. El escenario se deriva de la fuente F09, sin valores libres del cliente. Los cambios posteriores de preferencia/revisión invalidan el trabajo anterior antes de la entrega; no se reasigna ni rehidrata a otra persona.

## Cola, retries y circuito

Una fila por (institución, evento, origen, sujeto, canal) con UUID estable de entrega. Estados queued, leased, delivered, suppressed, dead_letter. Claim con lease entre 1 y 60 segundos (30 por defecto) y fencing UUID nuevo; solo el dueño de un lease vigente puede finalizar. El reloj de PostgreSQL decide. Tres intentos por ciclo; backoff de 1 y 2 segundos y DLQ terminal al tercer fallo. Si proceso/DB cae, el lease persiste y se recupera al expirar; si agota presupuesto pasa a DLQ. El worker procesa un plan y una entrega por tick; no duerme si hay trabajo, espera 1s al quedar ocioso o ante fallo de base de datos. No usa Redis ni dependencia nueva.

Circuito persistente por tenant/canal: tres fallos (incluida expiración de lease) abren pausa de 10 segundos; después permite una sola sonda vigente por canal; además, se limita a un lease vigente por tenant/canal en cualquier estado del circuito; éxito cierra, fallo vuelve a abrir. No bloquea otros canales/instituciones. Al ser sandbox los valores son conservadores y deliberadamente fijos; límites y SLO reales deben validarse con carga y proveedor.

## Entrega, recuperación e idempotencia

El worker reautoriza audiencia y verifica revisión de miembro/preferencia; si cambia, estado suppressed. Renderiza revisión fijada mediante el renderer estricto F10.02. Template inexistente/inválido pasa a DLQ con código cerrado. Adaptador sintético **solo** inserta un receipt único por delivery_id con hash del contenido renderizado; receipt y estado delivered se confirman en la misma transacción. No almacena contenido renderizado ni dirección, no abre sockets del proveedor, no envía correo ni escribe bandeja de usuario. ACK perdido después del commit no repite efecto lógico; lease expirado/reemplazado no es válido. Cuando en F10.06 se habilite un proveedor, deberá soportar idempotencia verificable y reconciliación; no se promete exactly-once externo.

## Operación y seguridad

`AULENTIS_NOTIFICATION_TEST=1`, `AULENTIS_NOTIFICATION_TENANT` UUID, `DATABASE_URL` loopback; los modos de worker sandbox son mutuamente exclusivos. API GET /api/v1/notification-deliveries devuelve hasta 100 metadatos, conteos, pendientes y circuitos a admin MFA tenant-scoped. No retorna sujetos, contenido ni leases secretos. POST /api/v1/notification-deliveries/:id/replay requiere origen, JSON exacto {expectedReplayCount:0}, binding y admin MFA; una sola repetición de DLQ sin receipt y con audiencia aún vigente. Conserva delivery_id y logs y agrega registro inmutable de actor/sesión. No permite reiniciar entregado ni suprimido; 409 si no es reproducible, 404 cross-tenant. No se abre el circuito por replay.

RLS forzada, privilegios select/insert/update restringidos por columnas; sin DELETE runtime, sin acceso de lector/onboarding. Guard SQL de fuente/recipiente, preferencia, lease, recepción, replay e historial. Historial de estado y receipt append-only. No API de envío arbitrario ni direcciones. Para revertir aplicación detener worker, conservar migración y journal; no eliminar pendientes. Los triggers forman parte del esquema nuevo y no realizan efectos externos aun con worker detenido. F10.04 programación, F10.05 bandeja/seguimiento y F10.06 integración real siguen pendientes.
