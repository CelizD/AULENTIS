# AULENTIS — Estado técnico inicial (baseline)

Referencia comprobada: main SHA 61f8790934fcda8b08133a473076442959ed56dc, [CI 48235586515](https://github.com/CelizD/AULENTIS/actions/runs/48235586515) exitoso. Se trata de un prototipo local, no de una plataforma productiva. La ampliación v1.0 es documentación, no ejecución de fases. Estado de cada bloque: no acreditado hasta contrastar evidencia específica.

| Fase | Estado | Observación |
|---|---|---|
| F00 | PARCIAL | Borradores; discovery externo pendiente |
| F01 | CANDIDATO | Fundación modular; 11/11 tests locales; Compose/CI y aprobación pendientes. Ver [acta](F01_FOUNDATION.md). |
| F02 | PARCIAL | SQL borrador sin ejecución acreditada |
| F03 | PLANIFICADO | Sin autenticación de servidor |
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
- packages/database/001_core_draft.sql: diseño propuesto, no ejecución PostgreSQL acreditada.
- .github/workflows/ci.yml: CI inicial exitoso; dependencias sin lockfile. No acredita carga, seguridad, integración, E2E ni piloto.

## Siguiente orden
F00.01–F00.06: validar alcance y decisiones; F01.01–F01.06: fundación reproducible. El discovery externo y aprobaciones pendientes no deben impedir prototipos con datos sintéticos, pero sí impiden cerrar F00/F24 según alcance. Ningún bloque se declara completado por esta documentación.
