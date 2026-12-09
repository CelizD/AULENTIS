# AULENTIS — Database Design v1.0 (diseño candidato)

F02 incorpora migraciones numeradas en packages/database/migrations, roles, repositorio y pruebas contra PostgreSQL 16. Acreditación pendiente de CI; el resto del diseño es candidato. Los modelos completos y restricciones de dominio se definen en los planes individuales.

| Esquema / dominio | Entidades clave | Invariantes |
|---|---|---|
| tenancy/identity | institutions, campuses, departments, memberships, roles, permissions, sessions | FK compuestas, pertenencia y vigencia; runtime no-owner |
| studio/records | apps, schema_versions, forms, records, revisions, relations | versión publicada inmutable, registro referencia versión |
| imports/formula | jobs, staged_rows, mappings, batches, formula_versions, calc_runs | hash, idempotencia, mapeo, AST, reconciliación |
| workflows/notifications | definitions, versions, runs, tasks, decisions, outbox, deliveries | transición atómica, único efecto lógico, historial |
| reporting | metric_versions, dashboards, report_jobs, snapshots | filtros autorizados y versión reproducible |
| operations | requests, tasks, meetings, reservations, attachments | exclusión temporal, autorización de archivo |
| academic/scheduling | programs, curricula, periods, groups, teachers, rooms, assignments, schedules | referencias válidas, revisión y publicación atómica |
| people | employees, contracts, leave_policies, leave_movements, incidents | segregación y conservación de saldo |
| finance | budgets, commitments, movements, orders, receipts, payment_batches | moneda/unidades menores, movimientos append-only, reversos |
| assets/quality | assets, movements, work_orders, indicators, evidence_versions, findings | historial, identificador único, evidencia |
| integrations/assist/saas | installations, external_ids, events, tool_invocations, plans, subscriptions, entitlements | scopes, idempotencia, secretos externos, cuotas |
| audit | audit_events, security_events | protegido contra modificación por runtime, payload mínimo |

## Convenciones obligatorias propuestas
1. Tabla tenant-scoped: institution_id NOT NULL, clave/índice que incluye tenant, relaciones con FK compuesta. Entidades globales explícitas y restringidas. Campus opcional solo si el recurso es institucional; validar pertenencia.
2. RLS deny-by-default, FORCE RLS donde corresponda; rol runtime no propietario ni BYPASSRLS. Contexto tenant en misma transacción derivado de identidad validada, no confiar en headers. Pruebas con dos tenants y pool reutilizado. Autorización por registro/campo en servicio, además de RLS.
3. JSONB de registros dinámicos validado por schema versionado; dominios financieros, seguridad, relación y estados críticos usan estructuras relacionales y constraints. No almacenar secretos ni binarios innecesarios en JSON.
4. Instantes UTC, fecha civil separada, zona institucional versionada; monto entero menor y currency ISO; revisiones optimistic locking, idempotency keys únicas y outbox atómico.
5. Migraciones secuenciales, expand/contract si cambio incompatible, backfill idempotente, backup y prueba restore; prohibir drops destructivos sin aprobación, retención y reversión verificadas.
