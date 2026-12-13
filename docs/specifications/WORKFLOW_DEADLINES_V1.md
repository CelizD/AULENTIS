# F09.05 — Vencimientos y delegación (sandbox)

RF-09.05 / AT-F09.05. Continúa [F09.04](WORKFLOW_ACTIONS_V1.md). No autoriza producción ni datos institucionales.

## Reglas

- Un administrador MFA registra una política SLA por workflow publicado, revisión y nodo humano. La revisión esperada evita cambios perdidos. Las revisiones son append-only (máximo 30); duración de 1 a 604800 segundos. Calendarios v1: `continuous` UTC 24×7, `weekdays_utc` días completos lunes–viernes UTC. No horarios laborales personalizados, festivos, zona local ni pausa de SLA en este bloque.
- Cada nueva tarea fija la revisión de política vigente al activarse; el trigger calcula y persiste `due_at`. Las revisiones posteriores no alteran deadlines existentes. Tareas anteriores sin SLA conservan su comportamiento; no hay backfill retroactivo.
- El administrador MFA puede delegar una tarea pendiente a un miembro activo del mismo rol (no requester), con ID idempotente, revisión del run y duración limitada. La delegación empieza al confirmar, excluye al asignado original durante su vigencia y no puede exceder el vencimiento. No encadenamiento, solapamiento ni autoaprobación. Revocación append-only devuelve la autorización original mientras siga vigente; suspensión o cambio de revisión invalida el permiso anterior. Un actor que ya no puede decidir tampoco puede reproducir una decisión mediante un permiso caducado.
- Al llegar al plazo, propietario y delegado quedan bloqueados incluso si el worker está detenido. El worker sintético registra la expiración una sola vez por tarea bajo el lock tenant. Si el sustituto fijado en la política sigue activo, conserva rol y revisión y cumple segregación, se escala al mismo task/run (la bandeja refleja el nuevo responsable). No se reinicia el SLA ni hay escalamiento repetido. El nuevo responsable puede decidir normalmente. Sin sustituto elegible, se agrega una transición terminal `failed / DEADLINE_EXPIRED` en la misma transacción. Una sustitución posterior invalidada queda bloqueada en espera; no se amplían privilegios ni se autoaprueba.
- Rechazo conserva la arista `reject` del grafo. Reenvío o nuevo intento es un run nuevo, explícito y auditado; no se reabre historia. F09.06 comprobará ese ciclo integral.

## Persistencia y seguridad

Migración 028: `workflow_sla_policies`, `workflow_task_deadlines`, `workflow_task_delegations`, `workflow_delegation_revocations`, `workflow_task_expirations`. FK compuestas, RLS forzada, grants de lectura/inserción acotados, permisos derivados de actor/MFA y revisión de membership. Los guards de BD usan la misma resolución de permiso que la bandeja y verifican la vigencia con reloj DB. La creación de deadline es automática y rechaza inserciones directas; el origen de transición de expiración es exclusivo de una expiración terminal válida. El journal conserva actor de política/delegación/revocación y fecha/resultado para expiración.

## Operación sandbox

- `GET /api/v1/flow-deadlines`: políticas, tareas y delegaciones recientes (100 por grupo); admin MFA. `/auth/flow-deadlines`: panel y formularios autenticados.
- `POST /api/v1/flow-deadlines/policies`: `workflowId, workflowRevision, nodeId, expectedRevision, calendar, slaSeconds, escalationSubject` (null termina por vencimiento).
- `POST /api/v1/flow-deadlines/{taskId}/delegate`: `delegationId, expectedRevision, delegateSubject, durationSeconds`.
- `POST /api/v1/flow-deadlines/{delegationId}/revoke`: objeto vacío. Todas las mutaciones requieren origin/binding vigentes.
- Worker workflow opt-in de F09.04: procesa una expiración por turno antes de reclamar una acción; reiniciar mismo tenant recupera plazos pendientes; la clave por tarea evita escalamiento repetido. No se envían mensajes reales. Consultar dashboard y detalle run antes de decidir si se inicia otro run. No modificar directamente deadlines ni delegaciones.

## Límites

Calendarios personalizados/festivos, ventanas laborales por institución, cambios de suplente tras escalamiento, notificaciones reales, alertas/SLO, carga institucional y pruebas de aceptación siguen fuera de este sandbox. AT-F09.05 prueba caducidad y escalamiento concurrente; los CI y la salida de fase se acreditan separadamente.
