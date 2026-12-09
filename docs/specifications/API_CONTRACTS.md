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
