# AULENTIS — Contratos API v1.0 (diseño candidato)

F01 introduce únicamente health/live y health/ready; no existe API de negocio implementada en la demo. Este documento fija las convenciones a validar en F00/F01 y completar por dominio; las rutas candidatas específicas se detallan en cada fase. No presentar otros endpoints candidatos como disponibles.

## Contratos transversales
- Business routes base /api/v1; operational health endpoints remain /health/live and /health/ready as in OpenAPI 1.0; JSON UTF-8; OpenAPI y esquemas versionados. Identificadores UUID opacos. Instantes ISO 8601 UTC, fechas civiles YYYY-MM-DD, timezone IANA. Money = {amountMinor: entero seguro o string decimal entero según contrato, currency: ISO 4217}; nunca número flotante autoritativo.
- Identidad de sesión verificada y contexto tenant/campus derivado del servidor. No aceptar un header o body como autorización. Validar campos permitidos, tamaños y scopes por operación.
- GET con cursor estable y límite acotado; filtros y orden allowlist. No devolver columnas ocultas. Consultas agregadas aplican autorización antes de agrupar.
- Mutaciones con idempotency key por tenant/actor/operación cuando haya reintento, revisión esperada/If-Match donde aplique, transacción y outbox. Conflicto 409; repetir misma clave y payload retorna resultado original; payload diferente con misma clave se rechaza.
- Errores {code,message,requestId,fieldErrors?}; 400 inválido, 401 sesión inválida, 403 insuficiente, 404 no visible según política, 409 conflicto, 422 regla de dominio, 429 límite, 503 temporal. Sin stack trace, secretos ni información de otros tenants.
- Trabajos largos: 202 con jobId, statusUrl y estado queued/running/succeeded/failed/cancelled; cancelación autorizada, reporte de errores y correlación. Webhooks firmados, replay protegido.

## Superficies candidatas
| Dominio | Operaciones | Control particular |
|---|---|---|
| F03 identidad | /auth, /me, /memberships, /sessions | OIDC y MFA, CSRF, revocación |
| F04 Core | /institutions, /campuses, /departments, /settings | scope institucional y auditoría |
| F06 Studio | /studio/apps, /schemas, /publish, /records | schema/version/record/field permission |
| F07 Data | /imports, /preview, /commit, /exports | staging, idempotencia, límites, descarga autorizada |
| F08 Formula | /formulas/validate, /evaluate, /publish | AST y versión, cuotas |
| F09 Flow | /workflows, /runs, /tasks/approve | asignación, revisión, segregación |
| F10–F12 | /notifications, /reports, /requests, /reservations | audiencias, agregación, reserva atómica |
| F13–F18 | /academic, /scheduling, /people, /finance, /assets, /quality | reglas de dominio y permisos específicos |
| F19–F21 | /connect, /assist, /platform/plans, /subscriptions | webhooks firmados, IA acotada, entitlements |
| F22–F25 | /health/live, /health/ready, métricas protegidas | no revelar secretos ni topología privada |

Cada PR debe definir esquema request/response, roles, códigos de error, límites, auditoría, idempotencia y pruebas contractuales. No utilizar API sin autorización de integración institucional.

## F03 — API sintética opt-in
`GET /auth` pantalla de acceso; `POST /auth/login` tenant UUID e invitación opcional; `GET /auth/callback` code/state; `POST /auth/logout` revoca y redirige al IdP; `POST /auth/backchannel-logout` JWT firmado del proveedor; `POST /auth/recovery` respuesta genérica. `GET /api/v1/me` actor; `GET /api/v1/security-notices` avisos de su propia cuenta/tenant; `GET /api/v1/memberships` admin/auditor; `GET /api/v1/campuses/:id` grant válido o admin; `POST /api/v1/invitations` subject/role no-admin; `POST /api/v1/memberships/suspend` subject no-admin. Mutaciones de privilegio requieren MFA. POST con Origin exacto salvo backchannel firmado. Cuerpo máximo 4096 bytes; JSON o formulario; errores code/requestId 400/401/403/404/413/429/503, no detalle sensible. Acceso de recuperación se delega al IdP; no hay entrega de correo productivo; SMTP aislado y reset real de una cuenta sintética sin MFA acreditados. La UI de negocio sigue aislada.

## F04.02 — Organigrama institucional (sintético)
- GET /api/v1/organization: admin autenticado, devuelve arrays campuses/buildings/departments/positions, con id, name, active, revision y referencias snake_case; máximo 1000 por tipo, 409 ORGANIZATION_LIMIT si excede. GET /auth/organization: árbol HTML accesible de solo lectura, escape y no-store.
- POST /api/v1/organization/{campuses|buildings|departments|positions}: admin + MFA, Origin exacto y JSON <=4096 bytes. Campos id UUID, name 1–160 caracteres, active boolean; buildings: campus_id; departments: campus_id, parent_id y building_id opcionales (null); positions: department_id. Sin revision crea; replay exacto de alta en revisión 1 devuelve fila; cambio de payload o revisión obsoleta da 409. Con revision entera positiva actualiza y aumenta revisión; campus de edificio/departamento y departamento de puesto no se cambian. Sin DELETE físico; active=false desactiva, active=true reactiva.
- 400 campos inválidos, 401 sin sesión, 403 rol/MFA, 404 identificador ajeno o inexistente, 409 reglas/duplicados/revisión. RLS, restricciones de jerarquía y auditoría transaccional; no aceptar institution_id ni headers como autorización. Solo alcance sintético.

## F04.03 — Membresías y ámbitos (sintético)
- GET /api/v1/memberships/details y GET /auth/memberships: admin + MFA, detalles subject, role, active, revision y scopes; no tokens. Máximo 1000 miembros/5000 grants; sin caché.
- POST /api/v1/memberships/manage: admin + MFA, Origin exacto, JSON <=4096. Campos subject, revision positiva, action (role/suspend/reactivate/grant/revoke); role requiere role; grant/revoke requieren campus_id UUID y department_id UUID o null. No se acepta tenant del cliente. Revisión obsoleta/duplicado/último admin: 409; miembro/ámbito ajeno o inexistente: 404; sin rol/MFA o auto-mutación: 403. Resultado {ok,revision}. POST /auth/memberships/manage formulario equivalente, redirige a pantalla. POST /api/v1/memberships/suspend legado conserva su interfaz y aplica las mismas garantías (sin revisión explícita).
- GET /api/v1/departments/:id: admin o grant campus completo/departamento exacto; campus y departamento activos, tenant de sesión. Sin herencia por subdepartamento. Cambios de rol/estado/ámbito revocan sesiones; rol/estado elimina grants previos con histórico. Invitación ordinaria solo rol no-admin, subject OIDC exacto y emisor todavía admin activo. Ningún token aparece en logs.

## F04.04 — Preferencias institucionales (sintético)
- GET /api/v1/settings: sesión activa, snapshot actual con version, locale, timezone, currency, brand_name, primary_color, secondary_color, campus_label, department_label, week_start, holidays, created_at; versión 0 y fecha null cuando no existe configuración previa. Sin actor en lectura general.
- POST /api/v1/settings: admin + MFA, Origin exacto, JSON máximo 4096 bytes. Enviar exactamente los campos anteriores salvo created_at, version es revisión esperada (0 para legado). locale es-MX/en-US; currency MXN/USD; timezone IANA validada contra PostgreSQL; marca 1–120 y etiquetas 1–60 caracteres sin etiquetas HTML/control; colores #RRGGBB; week_start 1–7, holidays array de hasta 50 fechas civiles YYYY-MM-DD únicas. Respuesta snapshot nuevo con actor_subject y fecha. 409 si revisión obsoleta; 400 inválido, 401 sin sesión, 403 rol/MFA/CSRF. No conversión de moneda ni reinterpretación de timestamps.
- GET /api/v1/settings/history?before=versión: admin/auditor, hasta 50 versiones descendentes anteriores al cursor (por defecto 2147483647); incluye autor e instante. No se permite UPDATE ni DELETE del historial al runtime.
- GET /auth/settings: formulario protegido bilingüe, edición admin MFA; POST formulario mismo origen crea versión y redirige. Marca de texto y colores, sin HTML arbitrario ni recursos externos.

## F04.05 — Contexto y administración
- GET /api/v1/context: actor activo, devuelve institution {id,name}, campuses [{id,name}] visibles (admin todos activos; demás por grant activo; etiquetas para ámbitos departamentales no amplían acceso), campus_id nullable, role y mfa. Límite 1000; 409 si excede. POST mismo endpoint: exactamente {campus_id: UUID o null}; 400 inválido, 404 ajeno/inactivo/sin grant; persiste en sesión, no cambia autorización. Al leer, selección inválida se limpia.
- GET /auth/context: panel y selector; POST /auth/context/campus formulario con context_binding; POST /auth/context/switch UUID de destino conocido, mfa y context_binding, inicia OIDC fresco; callback exige mismo subject y misma sesión de origen aún activa, retira origen y login valida destino, nuevo contexto vacío. No directorio global. Fallo de destino tras retiro exige login. No-store, CSRF Origin.
- GET /auth/organization incluye edición para admin MFA; POST /auth/organization/{campuses|buildings|departments|positions} formulario con revisión y context_binding, redirige tras éxito; CRUD y validación F04.02. Formularios /auth/settings, /auth/memberships/manage y /auth/memberships/invite exigen context_binding; 409 STALE_CONTEXT si no coincide con sesión. JSON API conserva contrato. No caché de consultas ni localStorage en panel.

## F04.06 — Auditoría institucional
GET /api/v1/audit?cursor=opaco: admin/auditor con MFA, 100 eventos ordenados por instante UTC, fuente e identificador; respuesta {items,next_cursor}. Fuentes onboarding, organization, membership, settings y security. Campos at,source,event_id,actor_subject,action,target,revision; actor null para alta por operador o preferencias iniciales. 400 cursor inválido, 401 sesión inválida, 403 permisos/MFA; no-store. Sin payload libre, token, hash de credencial ni datos ajenos. Rechazos autenticados de servicio 400/403/404/409 registrados sin valores rechazados; errores previos a sesión no atribuidos.

## F06.01 — Contrato Studio v1 (sin endpoints)
`@aulentis/domain/studio` especifica esquema y valor canónico de nueve tipos. El contexto de autorización se deriva de sesión y resolvers confiables; no se acepta tenant desde JSON. Véase [F06.01](../progress/F06_STUDIO.md) para límites y errores. No hay endpoints Studio de negocio ni persistencia habilitados en F06.01.


## F07.05 — Conciliación de importación (candidato sandbox)
- GET /api/v1/import-batches?after=UUID: admin MFA; items (stage_id, receipt_id, entity_id, schema_revision, row_count, created_at, state committed/cancelled/reversed, reversed_at) y nextAfter; 50 por página, cursor UUID exclusivo, orden por fecha descendente e ID de desempate; cursor ajeno/inexistente 404.
- GET /api/v1/import-stages/:id/report: admin MFA; stage_id, receipt_id, stage_hash, entity_id, schema_revision, mapping_version, state, committed_at, reversed_at, reconciliation (matched/mismatch/legacy_source_unavailable/not_applicable), counts (source, skipped, errors, linked, inserted, updated, changedSinceCommit), money (source, committed, previous, adjustment) y links de hoja/fila/registro/revisiones; rollbackCandidate solo informativo. Cada total incluye field, currency, count y amountMinor string; ajuste field,currency,amountMinor string; fuente null si no hay resumen, no se infiere. Agregados de revisiones confirmadas, no valores fuente individuales, no mezcla de monedas.
- POST /api/v1/import-stages/:id/rollback: admin MFA, Origin exacto, X-Context-Binding, application/json <=1024 bytes, exactamente {stageHash (64 hex), idempotencyKey (UUID minúsculo)}. Devuelve {stage_id,idempotency_key,created_at,row_count}; idempotencia de reversión por tenant, mismo lote/hash/clave retorna el mismo recibo. Conflictos 409 por clave reutilizada, lote ya revertido con otra clave, hash, estado, esquema/registro cambiado, inconsistencia o reversión insegura. 400 inválido, 401/403 credenciales/permisos, 404 lote ajeno o inexistente; sin caché. Reversión append-only atómica; no cambia outcome original ni borra historia. Límites de F07.04; sin producción.
