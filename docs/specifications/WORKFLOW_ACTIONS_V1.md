# F09.04 — Workers y tolerancia a fallos (sandbox)

RF-09.04 / AT-F09.04, BR-07/09/19/20. Sigue a [ejecución F09.03](WORKFLOW_EXECUTION_V1.md). No activa el piloto institucional.

## Contrato transaccional

- SQL 027 agrega outbox/cola `workflow_action_jobs`, recibos `workflow_action_effects` y journal `workflow_action_events`. Al insertar una transición `waiting_action`, la misma transacción encola la acción del snapshot fijado. Una clave compuesta tenant/run/nodo impide duplicados; solo se reanudan runs esperando acción al migrar desde 026.
- Claim por tenant, orden de disponibilidad y bloqueo transaccional; lease de 30 segundos predeterminado (1–60 segundos), token aleatorio rotatorio y 3 intentos máximos. Lease vencido se recupera por el siguiente consumidor; tercer lease vencido pasa a dead letter con error sanitizado.
- Resultado `delivered`: recibo interno único + estado job + siguiente transición del run + posible siguiente outbox en la misma transacción. Un receipt aislado, una transición sin trabajo terminal o una modificación de un trabajo terminal no deben confirmar. Reintentos con token viejo son inertes. Un fallo de transacción revierte todos los efectos.
- Error recuperable: `queued` con espera exponencial 1s y 2s, hasta tres intentos. Error final: `dead_letter` y run `failed`, sin recibo. No se reintenta manualmente una acción terminal.
- Cancelación admin MFA, binding/origen, revisión esperada, membership vigente y sesión verificable. Solo queued/leased; cancela job/run en una transacción. No revierte un efecto entregado ni permite que un lease cancelado entregue después.
- La instancia de worker se configura para un solo tenant sintético. Las acciones son continuación de un run previamente autorizado, no peticiones emitidas en nombre de una sesión interactiva. Una institución inactiva no recibe nuevos claims. El catálogo cerrado `audit_marker` y `notification_requested` produce únicamente recibos en PostgreSQL, **no envía notificaciones reales**, webhooks, transferencias ni correos.

## Operación

`GET /api/v1/flow-jobs` (admin MFA): últimos 100 trabajos con estado/intentos, plazo, código seguro y contadores por estado para todo el tenant. No expone token de lease, sesión, input ni credenciales. Vista `/auth/flow-jobs` con cancelación POST; JSON `POST /api/v1/flow-jobs/{jobId}/cancel`, cuerpo `{"expectedRevision": 1}` y binding vigente.

Runbook sintético: usar URL runtime loopback y tenant autorizado en `AULENTIS_WORKFLOW_TENANT`; configurar `AULENTIS_WORKFLOW_TEST=1` (excluyente con workers de fórmulas/exportación); ejecutar `pnpm worker`. Confirmar evento `worker.workflows.started`. Ante caída, reiniciar consumidor con el mismo tenant, esperar expiry, comprobar contadores y run; no editar leases ni recibos directamente. Un dead letter permanece investigable por código e historial. Si procede reprocesar, iniciar **nuevo** run explícito desde UI con identificador nuevo (revisar los efectos previos; nunca repetir una operación real automáticamente). Ante backlog, comprobar disponibilidad PostgreSQL, estado y lease; detener nuevo trabajo si hay anomalías; no restaurar ni borrar manualmente filas. SIGTERM permite concluir el ciclo activo.

## Límites de evidencia

Los contadores por estado y journal son métricas operativas locales, no alertas ni SLO de producción. Entrega interna única es una garantía transaccional de PostgreSQL, no una garantía exactly-once hacia terceros. Antes de producción se necesitan adaptadores idempotentes, secretos/vault, cuotas, retención, telemetría, carga, estrategia de recuperación, revisión institucional y seguridad externa. F09.05 aborda vencimientos y delegación; F09.06 la ejecución integral.
