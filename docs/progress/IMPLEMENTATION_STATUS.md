# AULENTIS — Estado de implementación

Referencia comprobada: main SHA 61f8790934fcda8b08133a473076442959ed56dc, [CI 48235586515](https://github.com/CelizD/AULENTIS/actions/runs/48235586515) exitoso. Se trata de un prototipo local, no de una plataforma productiva. La ampliación v1.0 es documentación, no ejecución de fases. Estado de cada bloque: no acreditado hasta contrastar evidencia específica.

| Fase | Estado | Observación |
|---|---|---|
| F00 | CERRADO INTERNO* | Gobierno/alcance sintético aprobado; [acta](F00_GOVERNANCE.md); discovery externo pendiente |
| F01 | CERRADO TÉCNICO* | 6/6 AT, CI y Compose aprobados; [acta](F01_FOUNDATION.md). |
| F02 | IMPLEMENTADO EN RAMA | 6 bloques, CI PostgreSQL aprobado 46/46 pasos; PR #10 pendiente de integración |
| F03 | BLOQUEADO PARA CIERRE | CI 46/46 pasos; F03.06 y aceptación pendientes; [evidencia y pendientes](F03_SECURITY.md) |
| F04 | PARCIAL | Áreas de demo únicamente |
| F05 | PARCIAL | CSS responsive inicial |
| F06 | PARCIAL | Constructor local |
| F07 | PARCIAL | CSV/XLSX primera hoja, local |
| F08 | PARCIAL | parseMoney/multiplyMoney básicos |
| F09 | PARCIAL | Transiciones locales |
| F10 | PLANIFICADO | Pendiente |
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
* Cierre aprobado, efectivo con CI verde de main del PR #9. F02.01 es siguiente. F00 institucional sigue pendiente hasta discovery autorizado; no se autoriza piloto ni datos reales.
