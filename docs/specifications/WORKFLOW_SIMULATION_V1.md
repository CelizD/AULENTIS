# F09.02 — Disparadores y simulación v1 (sandbox)

RF-09.02 / AT-F09.02, BR-07/09/19/20. Issue [#41](https://github.com/CelizD/AULENTIS/issues/41).

## Contrato de diseño

Un disparador es una configuración versionada, **no una suscripción activa**. Solo se registra contra una revisión publicada de workflow y su esquema Studio vigente. El catálogo cerrado v1 contiene:

| `kind` | `config` | Evento hipotético | Coincidencia |
|---|---|---|---|
| record_changed | `{"field":"eligible"}` | `{"kind":"record_changed","changedFields":["eligible"]}` | Clave incluida, escalar no condicional del catálogo confiable |
| scheduled_date | `{"date":"2028-02-29"}` | `{"kind":"scheduled_date","date":"2028-02-29"}` | Día UTC exacto, no recurrencia ni calendario real |
| api_event | `{"name":"demo.received"}` | `{"kind":"api_event","name":"demo.received"}` | Nombre exacto, minúsculas, segmentos de identificador, hasta 64 caracteres |

La definición incluye `contractVersion:1`. No se aceptan selectores de red, código, payload libre, URLs, comodines ni campos desconocidos. El cambio de campo es una afirmación hipotética del simulador; no se lee ni modifica un registro.

## API y UI institucional

Todas las rutas exigen servidor sintético explícito y admin MFA con `studio.manage`; POST utiliza origen exacto y binding de sesión. Prefijo `/api/v1/workflows/{workflowId}`:

- GET `/triggers`: catálogo cerrado y última revisión de cada configuración.
- POST `/triggers/{triggerId}/register`: `{expectedRevision,workflowRevision,definition}`; 0 crea, revisión vigente añade; 201. Conflicto 409; no actualización in-place.
- GET `/triggers/{triggerId}/versions/{revision}`: historial inmutable y pin del workflow.
- POST `/simulate`: candidato `{source:"candidate",workflowRevision,trigger,event,values,decisions}` (borrador/publicado guardado), o registrado `{source:"registered",triggerId,triggerRevision,event,values,decisions}`. Se usa la revisión exacta, no una sustitución automática por la última. El esquema debe seguir vigente, incluso para un pin histórico.

UI `/auth/workflows/{id}/triggers` accesible desde editor, formularios nativos e informe HTML escapado de simulación. Los valores y decisiones se introducen como JSON sintético. No se devuelven valores, nombres de personas, ni payload original.

## Motor puro

Recompila el grafo F09.01 y evalúa condiciones por el DSL F08, sin JS arbitrario. Verifica los valores provistos por el catálogo de tipos F08 (incluye moneda y valores exactos; enum se comprueba sintácticamente, no resolución de opciones ni registros). Evalúa únicamente nodos alcanzados; las entradas ausentes para una condición alcanzada dan error. Las decisiones se indican por ID de nodo de aprobación: `approve`, `reject`; ausencia detiene en `awaiting_decision`. Los roles y acciones son simbólicos, no asigna personas ni altera permisos. Resultados deterministas con `mode:"simulation"`, `effectsApplied:false`, pin de workflow/schema/trigger y lista de pasos con ruta, rol, intención y condición; códigos seguros, no traza interna.

Estados: `not_triggered`, `completed`, `awaiting_decision`, `invalid_workflow`, `invalid_input`, `condition_error`. Errores estructurales de solicitud: HTTP 400. No corrige silenciosamente tipos ni condiciones. Máximos: 30 nodos, 60 aristas (F09.01), 40 entradas sintéticas, 30 decisiones, 48 KB de valores y presupuesto de 8192 operaciones compartidas F08. Evento con hasta 40 campos y sin duplicados.

## Persistencia y seguridad

Migración 025: historial append-only, FK compuestas tenant/workflow/revisión, sesión y actor; RLS forzada; guard de admin MFA, pin vigente publicado, shape de definición, fecha/campo válido, secuencia y cuotas bajo lock tenant. 10 configuraciones por workflow, 30 revisiones por configuración, 500 revisiones totales por tenant. Solo se audita registro de configuración (`workflow.trigger_registered`, sin payload); simulación exitosa o con diagnóstico no registra datos operativos ni el contenido. Los controles de sesión, rate limit y auditoría de denegaciones continúan activos.

## Aceptación candidata

`pnpm test`, `pnpm typecheck`, `pnpm format:check`, `pnpm lint`, `pnpm build`, `pnpm test:db` (incluye `apps/api/tests/workflow-simulation.integration.mjs`). Pruebas de coincidencia/mismatch, fechas, seguridad, rutas, errores de sintaxis y ejecución, decisiones explícitas, inmutabilidad/versiones, conflictos, aislamiento, schema drift, formularios HTML y conteos de tablas operativas antes/después. No se añaden runs, tareas, emails, workers, eventos reales ni scheduler. F09.03 implementará transiciones y asignaciones efectivas; F09.04 workers; F09.05 vencimientos/delegación; F09.06 aceptación integral. Sin autorización para producción, piloto ni datos reales.
