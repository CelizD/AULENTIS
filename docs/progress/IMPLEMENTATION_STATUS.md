# AULENTIS — Estado de implementación

Referencia comprobada: main SHA ac40e2d3f509b8e4815ec099910d2ac37b5bfda5, [CI main #154](https://github.com/CelizD/AULENTIS/actions/runs/49152180778) aprobado. Se trata de un prototipo local, no de una plataforma productiva. La ampliación v1.0 es documentación, no ejecución de fases. Estado de cada bloque: no acreditado hasta contrastar evidencia específica.

| Fase | Estado | Observación |
|---|---|---|
| F00 | CERRADO INTERNO* | Gobierno/alcance sintético aprobado; [acta](F00_GOVERNANCE.md); discovery externo pendiente |
| F01 | CERRADO TÉCNICO* | 6/6 AT, CI y Compose aprobados; [acta](F01_FOUNDATION.md). |
| F02 | INTEGRADO A MAIN | 6 bloques, CI 69/69 pasos incluyendo main; [acta técnica](F02_PERSISTENCE.md) |
| F03 | BLOQUEADO PARA CIERRE | Integrado a main; CI 69/69 pasos; [F03.06 #12](https://github.com/CelizD/AULENTIS/issues/12) y aceptación pendientes; [evidencia y pendientes](F03_SECURITY.md) |
| F04 | CERRADO TÉCNICO | [F04.01 onboarding, F04.02 organigrama F04.03 membresías y F04.04 preferencias y F04.05 selector/panel y F04.06 auditoría](F04_INSTITUTIONAL.md); CI 69/69; [acta](F04_CLOSURE.md) |
| F05 | INTEGRADO A MAIN — cierre técnico | PR #15; CI previo 50/50, autorización expresa; [acta candidata y decisión](F05_CLOSURE_CANDIDATE.md); AT-X08 manual pendiente, no cierre integral ni producción |
| F06 | CANDIDATO | F06.01–05 integrados (CI main #111); [acta F06.06](F06_CLOSURE_CANDIDATE.md), cierre sandbox condicionado a AT-X03 y CI de main |
| F07 | INTEGRADO A MAIN — candidato cierre | [F07.01 ingesta segura, F07.02 análisis y mapeo](F07_DATA.md); F07.01–F07.06 integrados sandbox, [acta candidata](F07_CLOSURE_CANDIDATE.md), cierre formal pendiente |
| F08 | INTEGRADO A MAIN — candidato técnico | [F08.01 DSL; F08.02 Money/Decimal; F08.03 grafo; F08.04 evaluador; F08.05 publicación y recálculo; F08.06 paridad](F08_FORMULA.md), PR #28 integrado con CI #137 aprobado; PR #30 integrado con CI #138/#139 aprobados; PR #32 integrado con CI #141/#142 aprobados; PR #34 integrado con CI #144/#145 aprobados; F08.05 integrado PR #36 CI #147/#148/#151; PR #38 CI #152/#153/#154 aprobados; [F08.06 integrado, aceptación institucional bloqueada](F08_CLOSURE_CANDIDATE.md) |
| F09 | INTEGRADO SANDBOX | [F09.06 integrado](F09_FLOW.md), PR #47; [aceptación institucional pendiente](F09_CLOSURE_CANDIDATE.md) |
| F10 | EN DESARROLLO | [F10.02 candidato sandbox](F10_NOTIFICATIONS.md), CI pendiente |
| F11 | PARCIAL | Conteos locales |
| F12 | PARCIAL | Plantillas locales |
| F13 | PARCIAL | Plantillas de horas y horarios |
| F14 | PARCIAL | Detección básica de conflictos |
| F15 | PARCIAL | Plantilla permisos |
| F16 | PARCIAL | Plantillas y cálculo básico |
| F17 | PARCIAL | Plantilla mantenimiento |
| F18 | PARCIAL | Plantilla de evidencias |
| F19 | PLANIFICADO | Pendiente de APIs autorizadas |
| F20 | PLANIFICADO | Pendiente |
| F21 | PARCIAL | Modelo conceptual |
| F22 | PLANIFICADO | Sin mediciones |
| F23 | PLANIFICADO | Sin auditoría acreditada |
| F24 | BLOQUEADO | Bloqueado por institución |
| F25 | BLOQUEADO | Bloqueado por piloto/infraestructura |

## Evidencia existente
- tests/engine.test.mjs: seis unitarias para motor simple (dinero, campos/fechas, CSV, escape, workflow secuencial y conflictos horarios).
- apps/web/src/app/page.tsx, apps/web/src/lib/templates.ts: demostración con datos ficticios y localStorage; no hay roles ni backend compartido.
- packages/database/migrations: DDL numerado y prueba PostgreSQL CI aprobada (PR #10 y #11).
- .github/workflows/ci.yml: CI F01 exitoso; lockfile versionado. No acredita carga, seguridad, integración, E2E ni piloto.

## Siguiente orden
* Cierre aprobado, efectivo con CI verde de main del PR #9. F10.02 es el bloque de implementación activo; F03.06 permanece abierto por dependencias transversales y aceptación. F00 institucional sigue pendiente hasta discovery autorizado; no se autoriza piloto ni datos reales.

