# F10 — Notificaciones (sandbox)

## F10.01 — Eventos y destinatarios (integrado)

Base main `0f02f0e6e0afbd5822ca00d9cadd01522d47ff62`, F09.06 PR #47 integrado y CI #172/#173 aprobados; [CI main #174](https://github.com/CelizD/AULENTIS/actions/runs/49170500625) aprobado. RF-10.01 / AT-F10.01 / BR-20/21. [Contrato y matriz v1](../specifications/NOTIFICATION_AUDIENCE_V1.md).

Catálogo cerrado de tres eventos autenticados por fuente persistente F09; audiencia efectiva de tarea (incluida delegación/escalamiento), solicitante de ejecución terminal y destinatario de intención de notificación interna entregada. Preferencias propias versionadas por evento/canal con MFA, CAS, RLS y guard SQL. UI propia y API, preview solo admin sin colas ni efectos reales. Centro habilitado por defecto; correo deshabilitado salvo preferencia expresa; excepciones obligatorias aún no autorizadas. Sin nueva dependencia, migración 029 aditiva. No datos reales, integración externa, cierre de fase ni piloto.

Evidencia: unitarias `tests/notification-policy.test.mjs`; HTTP/DB `apps/api/tests/notification-audience.integration.mjs`; [PR #48](https://github.com/CelizD/AULENTIS/pull/48) integrado a main `54f8cd6df6a040084bd0f369e07b941a60dd12c0` tras [CI #175](https://github.com/CelizD/AULENTIS/actions/runs/49174697878) y [CI #176](https://github.com/CelizD/AULENTIS/actions/runs/49174717027) aprobados.

Validación local final: Node 22.22.0 / pnpm 10.28.2, 123/123 unitarias (2 nuevas), format, typecheck, lint y build aprobados. PostgreSQL 16 aislado, 26 scripts orden CI, 37/37 casos aprobados (AT-F10.01 incluye migración y audiencia). Se ejecutó además una primera regresión con esquema completo (36/36). La prueba final demoró 029 hasta poblar F09 con los scripts previos: comparó conteos y digest de siete tablas de journal F09 antes/después, tabla preferencias inicialmente vacía, reaplicación no-op. CI incluye esta puerta de upgrade. MFA, binding, revisión concurrente, falsificación de audiencia, opt-in/out, exclusión cross-tenant, delegación/revocación, expiración/escalamiento, suspensión, receipt válido, rechazo de marker/no entregado, HTML propio y guard de escritura ajena e inmutabilidad verificados. CI de PR #175/#176 aprobados. CI de main [#177](https://github.com/CelizD/AULENTIS/actions/runs/49175113094) en ejecución al iniciar F10.02. Sin cierre institucional.

## F10.02 — Plantillas y localización (candidato local)

Base `54f8cd6df6a040084bd0f369e07b941a60dd12c0`, árbol idéntico al de F10.01 revisado. RF-10.02 / AT-F10.02. [Contrato v1](../specifications/NOTIFICATION_TEMPLATES_V1.md). Migración 030 aditiva y editor admin MFA en sandbox: 12 fixtures, escenarios cerrados, traducción es-MX/en-US, texto escapado y HTML fijo, historial inmutable por institución, canal y locale con CAS, RLS, guard y vista previa sin entregas. Sin dependencias nuevas.

Evidencia: `tests/notification-templates.test.mjs`, `apps/api/tests/notification-templates.integration.mjs`. CI remoto y aceptación pendientes. F10.03–06 conservan outbox, programación, bandeja y aceptación integral.

Validación local: Node 22.22.0 / pnpm 10.28.2, 129/129 unitarias (6 nuevas), formato, typecheck, lint y build aprobados. PostgreSQL 16.11 aislado: regresión ordenada de 27 scripts (39 pruebas); upgrade 029→030 con conteo/digest de preferencias pobladas, tabla inicialmente vacía, reaplicación no-op; pruebas de preview, traducción, escapes, validación, MFA, binding/origen, concurrencia, historial, guard SQL y RLS, sin despliegue ni entregas. CI completo de Docker/IdP, restauración, navegador y aceptación institucional se mantienen como puertas remotas.
