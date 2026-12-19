# Security and privacy (draft)
## Prototype boundary
This is a local browser-only demonstration: localStorage is not secure institutional storage. No real names, credentials, student records, payroll or financial data. No claims of authentication, authorization, multi-tenancy, durable audit, encryption at rest or compliance. Clear browser data after a demo.
## Production controls
OIDC with enforced MFA for privileged roles, short-lived sessions and revocation; server-side membership validation, least privilege, tenant-filtered composite keys, PostgreSQL RLS on every tenant table and a non-owner DB role without BYPASSRLS. Derive tenant context from verified identity, not request headers. Never expose DB credentials. Use CSRF protection for cookie-authenticated actions, secure cookies, parameterized SQL, strict CSP, rate limits, file limits, content inspection, encrypted storage, access logs and backups. Log only metadata, preserve append-only audit separately and test recovery.
## Imports
Reject unsupported formulas, macros and external connections. Do not execute spreadsheet content as code. Restrict file size, rows and columns, sanitize exported CSV formula prefixes. Production must stream/decompress with quotas and scan uploads before parsing; browser demo limits are not a sandbox.
## AI and external integrations
Opt-in, minimum necessary data, allowlisted tools, context-bound permissions and human confirmation for writes. No payment approval, grade edits or destructive actions by AI. Verify vendor data processing and residency terms.
## Release blockers
Threat model; dependency lock and audit; cross-tenant and field authorization tests; session tests; restore drill; external security review; legal review of Mexico privacy obligations; university agreement and approved retention.

## F01 — Fundación sintética
API limitada a health, sin conexión a datos; logs de ruta allowlist, estado, duración y UUID de correlación. El modo no demo se rechaza. No se aceptan headers de identidad ni se habilitan datos reales. CI requiere lockfile, auditoría y licencias; la auditoría y revisión formal deben verificarse antes del cierre.

## F03 — Frontera de identidad sintética
API de seguridad opt-in en loopback, sesiones persistentes con hash/TTL, JWT RS256 + issuer/audience/state/nonce/PKCE, CSRF, permisos, revocación idempotente por JTI, recuperación por código de un uso, límites compartidos PostgreSQL y avisos de seguridad; no es servicio productivo. Ver [controles, threat model y pendientes](progress/F03_SECURITY.md).

## F04.04 — Configuración institucional
Snapshots inmutables con actor, fecha, RLS y revisión esperada; solo admin MFA escribe, admin/auditor consulta historial. Texto y colores validados, escape contextual, CSP estricta sin recursos de marca externos; no se permite cargar HTML/SVG ni URL de marca. No se habilita producción.

## F04.05 — Contexto institucional
Campus de sesión no otorga acceso: revalidar grants y estado, FK compuesta y RLS. Cambio de institución requiere OIDC fresco con mismo subject y sesión de origen; retiro de sesión anterior y membresía activa destino. Context binding en formularios, no-store, sin caché cliente. Panel privilegios por rol/MFA, validación servidor independiente de UI.

## F04.06 — Auditoría institucional
Lectura exclusiva admin/auditor MFA, proyección fija y RLS; historial append-only para runtime, sin borrado; rechazo autenticado persistido tras rollback. Alta por función de operador sin credencial en evento. Restore cifrado sintético y comparación de hashes/RLS. No es certificación externa ni prueba de producción.

## F06 — Studio y migraciones
RLS institucional, admin MFA para publicación/migración, grants explícitos por campo/registro, cuotas y journal append-only. Migración exige simulación y hash de estado, revoca ACL delegadas, preserva historia y bloquea acceso delegado a épocas anteriores. Los recibos no almacenan valores. Rollback compensatorio condicionado a ausencia de cambios posteriores, validación y cuotas. No habilita producción ni sustituye revisión externa. Ver [acta F06](progress/F06_CLOSURE_CANDIDATE.md).

## F07.01 — Ingesta segura
Ingesta API admin MFA con cuarentena temporal, SHA-256, cuotas, ZIP y XML restrictivos, no macros, fórmulas ni conexiones externas, recibos RLS sin contenido de archivo. No escritura Studio. Ver [registro F07](progress/F07_DATA.md). Antivirus y retención productivos pendientes.

## F07.02 — Análisis y mapeo
Reingesta exacta por SHA del recibo institucional, sesión admin con MFA y binding, no-store y CSP hash exclusivo para UI; valores solo texto, sin almacenamiento de archivo o muestras. SQL 018 conserva configuraciones append-only RLS y esquema publicado fijo; no autorización de escrituras Studio. Validación completa de staging y pruebas de carga/antivirus antes de producción pendientes.

## F07.03 — Staging temporal
Admin MFA, binding, reingesta con SHA, mapping/schema fijados, validación canónica y relaciones tenant-local, RLS forzada en SQL 019; lotes acotados, vigencia 24h y purga de expirados al crear otro lote. Reporte CSV sin datos fuente. No commit Studio. Antes de producción: retención autónoma, cifrado/backup, pruebas de carga y revisión de privacidad.

## F07.04 — Confirmación de lotes
Admin MFA + contexto y origen, hash del plan, idempotencia tenant, bloqueo y transacción atómica; SQL 020 mantiene resultados/enlaces sin valores fuente, RLS y no mutación. Revalidación destino antes de confirmar. Sin confirmación parcial; máximo 100 filas sandbox. Retención y worker durable asíncrono pendientes antes de producción.

Dependencias F07.04: corregido GHSA-2756-j7rr-9464 mediante unzipper 0.12.5. Riesgo residual GHSA-c6wh-w8c3-cv3g (moderado, glob vía ExcelJS/archiver/archiver-utils); revisar actualización compatible y pruebas de exportación antes de producción. El umbral CI high no se modificó.


## F07.05 — Reconciliación y reversión
Admin MFA, contexto y origen en mutación; SQL 021, RLS forzada en resumen/journal, sin UPDATE/DELETE al runtime. Reportes muestran solo metadatos y agregados monetarios autorizados por campo/moneda (no valores individuales). Hash vinculante y clave idempotente; mismo bloqueo tenant para verificar y compensar revisiones, sin pérdida de historia ni reversión parcial; referencias, esquema, permisos y cuotas se revalidan. La reversión no es un borrado de privacidad. Sin retención productiva, carga ni revisión externa; lotes legacy no acreditan conciliación independiente del origen.

## F07.06 — Exportaciones
RLS forzada para cola y journal; sesión MFA original, membresía/grant/schema y revisiones de filas revalidados al generar y descargar, sin ampliación de ACL. Filtros autorizados, referencias y hash de petición en vez de filtros crudos; cuotas; transiciones controladas; archivo verificado SHA-256, descarga POST con binding, no-store y auditoría correlacionada por request_id. CSV neutraliza fórmulas en texto y XLSX solo escribe celdas de texto; sin macros, conexiones externas, adjuntos ni relaciones. Worker opt-in y tenant explícito en loopback sintético. Expiración lógica 15 minutos; purga física dependiente de actividad del worker. Antes de producción: cifrado/retención/backup de artefactos, limpieza autónoma, escalamiento y observabilidad, política de cuotas históricas y remediación del aviso moderado glob transitivo. El journal acredita autorización de entrega, no persistencia de bytes en el cliente. Ver [registro F07](progress/F07_DATA.md).

## F08.01 — Lenguaje de fórmulas
DSL allowlist v1, AST JSON con forma estricta, sin eval/Function, enlaces, llamadas arbitrarias ni acceso a propiedades/valores. Rechazo de ciclos del objeto AST, nodos repetidos, metadatos falsificados, getters, profundidad/nodos/tokens/fuente acotados y campos ajenos al catálogo autorizado. Inferencia de tipos por nodo, moneda explícita sin mezcla, literales numéricos string; no evaluación, datos, persistencia ni API activada. El catálogo debe ser proyección confiable del schema y permisos de Studio por tenant en la fase de integración; no se acepta catálogo cliente como autorización. Error sin contenido fuente. F08.02–06 pendientes (aritmética/rounding, dependencias, presupuesto, publicación, aceptación). Ver [contrato v1](specifications/FORMULA_LANGUAGE_V1.md).

## F08.02 — Dinero exacto
Aritmética BigInt acotada; representaciones JSON canónicas inmutables, sin coerción Number de decimales o de dinero de entrada; solo conversiones exactas a enteros seguros Studio. Moneda explícita sin mezcla/FX, overflow/escala/división por cero/error de precisión fallan cerrado, política de redondeo versionada y explícita, validación estricta de operandos y objetos, sin getters. Errores sin valores ni información monetaria de entrada. Sin evaluación ni cambios persistentes; política sandbox half_even no es aceptación de pagos reales. Validar campo destino, permisos y versión antes de futura publicación. Ver [precisión v1](specifications/FORMULA_PRECISION_V1.md).

## F08.03 — Dependencias y versiones
Grafo puro acotado por entidad/institución y revisiones de schema/grafo; aristas inferidas de sintaxis tipada, pins exactos y versiones de contrato, validación de destino; no acceso externo, referencias ajenas al catálogo, ciclos ni mutación de una revisión retenida. Detección de grafos clonados/forjados mediante identidad verificada en proceso, sin usar metadatos de cliente como autorización. Invalida solo dependientes y bloquea scope/versiones obsoletas, transiciones entre instituciones y regresiones; si schema cambia, invalidación completa. WeakMap y plan no son permisos ni evidencia persistente: la futura publicación debe autenticar, comprobar grants/versiones, revalidar schema/registro y reconstruir desde datos confiables. Errores sin valores; no registrar source, claves del ciclo, IDs ni catálogo. Sin DB, red, ejecución ni resultados. Ver [grafo v1](specifications/FORMULA_GRAPH_V1.md).

## F08.04 — Evaluación y errores
Interpretación pura de AST revalidado o grafo de identidad/scope comprobados, política v1 explícita, presupuesto de nodos compartido por grafo, IF perezoso y null explícito; sin código arbitrario, I/O, caché cliente ni persistencia. Proyección exacta de entradas escalares autorizadas, validación sin coerción/getters, errores code/path/causeCode/contador sin valores; fallo no retorna resultado parcial. Trazas de referencias y ramas son información derivada, nunca log público. El servicio F08.05 debe verificar identidad/permisos, revisiones, schema y destino; aislar ejecución y limitar tamaño de cuerpo/trabajo/historial y caché antes de activar. Ver [evaluador v1](specifications/FORMULA_EVALUATOR_V1.md).

## F08.05 — Publicaciones y cálculo persistente
Migración 023 RLS forzada por tenant, FKs compuestas, catálogo publicado y escalar sin campos condicionales, solo admin MFA; scope y revisiones derivadas servidor. Publicaciones/items/resultados append-only; jobs con transición terminal y conteo verificado por triggers. Worker explícito sandbox loopback, valida sesión/membresía/tenant/esquema/revisión en cada item, transacción corta con el lock tenant, PK por registro/trabajo, sin caché de cliente y sin modificar datos fuente. Baseline solo resultados históricos exitosos del mismo actor y scope/schema con revisiones comprobadas; explica diferencias y valida destinos. UI y API del titular activo; no logs de valores y trazas; auditoría sin payload. Cuotas de historial, sin purga/backup específico, carga ni revisión institucional: [contrato v1](specifications/FORMULA_PUBLICATION_V1.md). No activar producción.


## F08.06 — Paridad y aceptación
Corpus de pruebas sintético versionado, sin datos personales ni hojas de usuario. El capturador opcional genera XLSX desde el corpus confiable y ejecuta Calc con perfil temporal, sin macros ni conexiones externas; no es un sandbox para documentos no confiables, no acepta archivos arbitrarios ni se expone al runtime. Reporte CI sintético, referencia con hash del corpus, diferencias allowlistadas por ambos resultados y causa exacta; bloquea drift, errores no previstos, referencias faltantes y fallos de salvaguardas. No se otorga aprobación institucional ni se flexibilizan permisos, precisión o RLS. Ver [paridad v1](specifications/FORMULA_PARITY_V1.md).


## F09.01 — Modelo de automatizaciones
Solo servidor OIDC sintético explícito, admin MFA, tenant derivado de sesión y esquema Studio publicado actual; usuario no controla catálogo/autorización. RLS forzada y FK compuestas en migración 024, revisión esperada y lock tenant; solo append, publicación copia borrador guardado. Validador acotado de grafo y DSL F08 no nullable, todas las ramas terminan, ciclos y huérfanos rechazados. Roles y acciones son intenciones cerradas sin ejecución; aprobación exige separación declarativa, enforcement en F09.03. UI CSP hash de script estático, escape y textContent, no localStorage ni datos arbitrarios; CSRF origin/binding, no-store, auditoría sin contenidos. Riesgos pendientes: permisos de ejecución, integración de outbox/worker, asignaciones/segregación, vencimientos, disponibilidad/retención, aceptación y revisión formal. Ver [workflow v1](specifications/WORKFLOW_MODEL_V1.md).


## F09.02 — Disparadores y simulación
Migración 025 append-only, RLS forzada por tenant, FK a revisión publicada, actor/sesión y catálogo de Studio vigente, guard de formato/selector/actor y cuotas con lock tenant. Registro exclusivamente admin MFA con binding/CSRF; auditoría sin payload. Motor puro sin adaptadores, entrega de eventos, clock de ejecución, identidades resueltas ni escrituras operativas; valores sintéticos validados por tipos F08, presupuesto compartido, decisiones explícitas y errores seguros. UI nativa escapada y sin scripts nuevos. Simulación no ejecuta ni concede permisos, ni crea tareas/correos/outbox; no se aceptan datos reales. Scheduler, recepción real API/eventos, transiciones, asignaciones y segregación efectiva quedan fuera de este bloque. Ver [simulación v1](specifications/WORKFLOW_SIMULATION_V1.md).


## F09.03 — Transiciones y asignaciones
Solo sandbox: administración MFA inicia run con pin de trigger/workflow/esquema y responsable por nodo validado contra identidad, rol y revisión vigente. Approval excluye iniciador y solicitante; sin override admin. Bandeja restringida al sujeto asignado y MFA, decisiones con revision/idempotency UUID, role/actor guard SQL, tenant derivado de sesión, lock y RLS forzada, FKs compuestas; tablas append-only y constraint diferido asegura que run/task/decision no se confirme sin transición. Entrada sintética persistida para reproducibilidad y no devuelta; historial de actores admin-only, no valores ni secretos en auditoría. Acción se detiene waiting_action, no outbox, worker ni envío. No permisos sobre registros/campus ni ejecución de datos reales. Revisión de retención, delegación y efectos externos pendientes. Ver [ejecución v1](specifications/WORKFLOW_EXECUTION_V1.md).

## F09.04 — Cola y workers sintéticos
RLS forzada y FK compuestas para jobs, receipts y journal; transiciones bajo el mismo lock tenant que el resto de ejecución. Claim con lease acotado, fencing token rotatorio, máximo tres intentos, backoff y dead letter; efecto interno único y avance del run atómicos. Cancelación requiere admin MFA, revisión, binding, sesión y miembro vigentes; un token revocado no completa el job. Listado y logs sin secretos ni payloads. Sin envío externo; no se promete exactly-once fuera de PostgreSQL. Revisar límites/capacidad, retención, telemetría, autorización de adaptadores y seguridad externa antes de producción. Ver [contrato](specifications/WORKFLOW_ACTIONS_V1.md).

## F09.05 — Autorización temporal y SLA
Políticas versionadas y deadline fijado al activarse tarea; delegación y revocación auditadas admin MFA, membresía/rol/revisión vigentes, segregación y prohibición de encadenamiento/solapamiento. El reloj DB bloquea la autorización anterior en el vencimiento incluso con worker detenido; el worker registra una única expiración bajo lock tenant y conserva el resultado en historial (escalamiento a sustituto autorizado o fallo terminal). RLS forzada/FK compuestas, binding/origen, sin valores fuente en panel/logs. Calendarios UTC continuos y weekdays; no festivos, SLA laborales personalizados, efectos externos ni aceptación productiva. Ver [contrato](specifications/WORKFLOW_DEADLINES_V1.md).


## F09.06 — Evidencia integral y trazabilidad
La prueba HTTP + DB + worker usa datos ficticios y rol runtime con RLS, verifica correlación de cada revisión con una única causa persistente, actores autorizados, versiones fijadas, carreras, recuperación, timeout y ausencia de efectos externos. Detalle administrativo MFA incluye iniciador y referencias UUID de decisión, trabajo o vencimiento; el solicitante no recibe esas referencias ni identidades de actores. UI escapa valores. Sin DDL ni cambio de permisos ni rate limit; no se registra input, secretos o lease en el detalle. Reenvío v1 es un nuevo run con UUID distinto, sin reabrir el rechazado; no hay correlación de negocio entre ambos. Los roles de Jefatura y Finanzas son revisores distintos configurados sintéticamente, no una política general de separación entre niveles. Revisión formal, datos autorizados, operación/retención y efectos externos quedan pendientes. Ver [acta candidata F09](progress/F09_CLOSURE_CANDIDATE.md).


## F10.01 — Audiencia de avisos sandbox y preferencias
Catálogo cerrado de tres eventos F09, preview solo admin MFA, fuentes persistidas tenant-scoped y sin destinatarios ni payload aceptados del cliente. Único responsable efectivo de tarea mediante guard F09.05 (delegación, vencimiento y revisión); solicitante activo con pin para terminal/recibo de notificación. Preferencia propia append-only con RLS y guard de sesión MFA/membresía/revisión, CAS y sin override admin. Centro habilitado por defecto, correo opt-in, sin excepciones obligatorias aprobadas; todos optativos. No envío ni almacenamiento de contactos; antes de futura entrega reautorizar ámbito y preferencias. Ver [contrato](specifications/NOTIFICATION_AUDIENCE_V1.md).

## F10.02 — Plantillas y localización
Sandbox admin MFA, tenant derivado de sesión, origen/binding y entrada cerrada. Migración 030 insert-only con RLS forzada, FK de actor/sesión, lock y CAS por institución/evento/canal/locale; guard SQL de actor, formato básico y revisión. Renderer estricto sin evaluación ni HTML/links controlados por usuario, escapes de texto, sin interpolar PII o payloads; límites de entrada y salida, revisión histórica, preview con escenarios sintéticos sin cambios de plantilla/entrega. Validación completa Unicode/escenarios en aplicación, guard SQL como segunda barrera. Sin adaptador externo; futura entrega debe revalidar variables, permisos, preferencias, localización, retención y prevenir autoenlace. Ver [contrato](specifications/NOTIFICATION_TEMPLATES_V1.md).

## F10.03 — Outbox y worker
Triggers capturan hechos F09 transaccionalmente sin backfill. Tenant lock, RLS forzada y claves compuestas; la misma audiencia F10.01 se comprueba al planificar y antes de receipt/replay, con revisiones fijadas de miembro/preferencia/template; si cambia se suprime. Lease con fencing y reloj DB, retries acotados, circuito tenant/canal, DLQ y replay único admin MFA con binding/origen y registro inmutable. Receipts y estado atómicos en DB sintética, no efecto externo, no direcciones ni cuerpo renderizado en persistencia/respuesta. No se promete exactly-once externo. Ver [contrato](specifications/NOTIFICATION_OUTBOX_V1.md).
