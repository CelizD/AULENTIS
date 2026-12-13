# F09.03 — Transiciones y asignaciones v1 (sandbox)

RF-09.03 / AT-F09.03, BR-07/09/19/20. [Issue #43](https://github.com/CelizD/AULENTIS/issues/43). Base F09.02 PR #42 integrado. No activación institucional.

## Alcance y decisiones

Un administrador MFA inicia exclusivamente una ejecución sintética explícita con configuración de disparador registrado y revisión exacta de un workflow publicado. Debe indicar un solicitante activo con rol requester y responsables por ID de **cada** nodo task/approval del grafo, incluso si una rama no se alcanza. El servicio deriva roles y revisiones de membresía del tenant de sesión, no de claims del cliente. Tarea requester: solo el solicitante. Approval: reviewer/admin según modelo, distinto del solicitante y del administrador que inició. Un admin no tiene override de aprobación. Todas las decisiones requieren MFA y la revisión de membresía fijada en la asignación; ante cambio de rol, suspensión o revocación, se deniega. Sin sustitución automática; si el siguiente responsable ya no está disponible, termina failed con código seguro. Delegación/escalamiento quedan para F09.05.

El inicio requiere esquema vigente. Una ejecución existente fija el esquema publicado, workflow y trigger: un cambio posterior no reescribe su historia ni lee registros actuales. No opera sobre un registro de Studio, datos reales, pagos ni scope de campus; es un run sintético institucional. Se retiene el input sintético para reproducibilidad, sin devolverlo en API/UI. No se resuelve a partir de datos de otra institución.

El planificador usa DSL y coincidencia de F09.02 sobre snapshot y decisiones persistidas; se detiene en el primer nodo humano pendiente. La ruta de aprobación se elige por decisión, no por valores o decisiones enviados al iniciar. Si llega a un nodo action, queda `waiting_action`; no entrega, no escribe outbox ni marca el efecto como ejecutado. F09.04 implementará el consumidor durable. Completed significa que alcanzó un end (incluye rechazo por ruta), no que toda aprobación fue positiva. Invalid input/workflow o condición inmediata inválida no crea run; condición alcanzada tras decisión puede producir failed auditable.

## Contratos HTTP y UI

Prefijo `/api/v1`; ambiente synthetic explícito, sesión válida de tenant, MFA, origen exacto y binding para POST:
- POST `/flow-runs/{runId}/start`: `{workflowId,triggerId,triggerRevision,requesterSubject,assignments,event,values}`, assignments mapa nodo→subject. Solo admin MFA. Run ID UUID es clave de idempotencia; repetición exacta por actor original retorna estado actual (200 replayed), payload distinto 409; creación 201. No coincide con trigger: 409 sin run.
- GET `/flow-runs`: listado admin o propios del solicitante; GET `/flow-runs/{runId}`: historia admin/solicitante, identidad de decisor solo admin; 404 fuera de alcance. No muestra payload de entrada, sesión, catálogo privado ni asignaciones.
- GET `/flow-tasks`: exclusivamente tareas pendientes del actor asignado, con pin de rol/revisión vigente, sin acceso a tareas ajenas.
- POST `/flow-tasks/{taskId}/decide`: `{decisionId,expectedRevision,outcome}`, UUID y revisión esperada. Tarea normal acepta complete; aprobación approve/reject. Actor no asignado, rol/MFA cambió o prohibición de separación: 403; otro tenant: 404; obsoleto/duplicado distinto: 409. Repetición idéntica del mismo ID autorizado: 200 con estado actual. Dos decisiones distintas simultáneas: una confirma, otra 409.
- UI `/auth/flow-runs`, `/auth/flow-runs/{runId}`, `/auth/flow-tasks`: formularios nativos, inicio JSON sintético, botones de decisiones de tarea, listado e historial escapados; navegación solo en sandbox con MFA.

## Invariantes de almacenamiento

Migración 026: tablas append-only workflow_runs, workflow_tasks, workflow_decisions, workflow_run_transitions, RLS forzada tenant, FKs compuestas run/workflow revision/trigger/task, auditoría con actor/sesión/revisión, sesión activa MFA, asignación vinculada a membresía vigente y segregación. Registro inicial, tarea siguiente, decisión e historial se escriben en transacción con lock tenant existente. Una sola decisión por tarea, una sola tarea por nodo/run (grafo acíclico), transición consecutiva, referencia a decisión previa, FKs sin borrado. Triggers de restricción diferidos impiden confirmar run, tarea o decisión sin su transición. El servicio recompila grafo y calcula ruta; guard de base comprueba pines, permisión del actor/rol, revisión y estructura de estado, no ejecuta DSL SQL. Máximo 500 runs/institución, 30 nodos, 31 transiciones, presupuesto de evaluación F08. No retención/purga institucional ni producción aprobadas; historial protegido sin UPDATE/DELETE de runtime. Eventos de seguridad run_started/task_decided sin valores.

## Evidencia candidata

`tests/workflow-execution.test.mjs`, `apps/api/tests/workflow-runs.integration.mjs`, `apps/api/tests/workflow-simulation.integration.mjs`: rutas task/aprobación/rechazo, espera en acción, 403 no asignado/autoaprobación/MFA, 404 cross tenant, carreras, replay, RLS, formulario, prueba SQL de guard de actor y de atomicidad diferida. AT-F09.02 compara también las nuevas tablas y sigue verificando cero escrituras en simulación. Ejecución real de workers, vencimientos y aceptación integral quedan fuera de este bloque.


## F09.06 — Trazabilidad integral

El detalle GET de una ejecución expone al administrador MFA autenticado `initiatorSubject` y referencias opcionales en el historial (`decision_id`, `action_job_id`, `deadline_task_id`). La transición inicial no tiene causa anterior; las siguientes contienen exactamente una causa durable, referenciada en el mismo tenant. El estado actual conserva los mismos campos para admin. La vista HTML muestra iniciador, revisión del esquema, revisiones de transición y referencias escapadas; el solicitante conserva únicamente el historial funcional sin identidades ni estas referencias. No se devuelven tokens, hashes de sesión, leases ni valores de entrada. El reenvío tras un end de rechazo es un nuevo run explícito e idempotente con otro UUID y, si procede, valores corregidos; la ejecución previa permanece inmutable. No existe enlace de linaje ni reapertura de run en v1. La prueba configura sujetos separados de Jefatura y Finanzas; la política v1 impide autoaprobación del solicitante/iniciador, no fuerza que todas las aprobaciones sucesivas pertenezcan a personas diferentes. Cualquier política institucional adicional requiere validación y versión explícita.
