# AULENTIS — Planes de desarrollo v1.0

**26 fases · 156 bloques de implementación · 156 casos AT específicos · 20 suites transversales.**

Formato: objetivo, condiciones de entrada, alcance y exclusiones, diseño/contratos, invariantes, seis bloques con RF/AT, entregables, pruebas, rollback, puerta de salida y registro de evidencias. Las fichas son especificaciones; no acreditan implementación. El prototipo y sus pruebas existentes permanecen en el repositorio.

[Roadmap maestro](../ROADMAP.md) · [Matriz de trazabilidad](TRACEABILITY_MATRIX.md) · [Puertas comunes](../specifications/RELEASE_GATES.md) · [Progreso inicial](../progress/IMPLEMENTATION_STATUS.md)

| Fase | Plan | Bloques | Estado inicial |
|---|---|---:|---|
| F00 | [Gobierno y alcance](F00-especificaciones.md) | 6 | Cierre interno aprobado; discovery externo pendiente |
| F01 | [Repositorio y arquitectura](F01-arquitectura-base.md) | 6 | Cierre técnico aprobado, efectivo tras CI de main |
| F02 | [Persistencia y aislamiento](F02-base-datos.md) | 6 | SQL borrador sin ejecución acreditada |
| F03 | [Identidad y permisos](F03-seguridad-identidad.md) | 6 | Sin autenticación de servidor |
| F04 | [Core institucional](F04-core-institucional.md) | 6 | Áreas de demo únicamente |
| F05 | [Design system](F05-design-system.md) | 6 | CSS responsive inicial |
| F06 | [Constructor de aplicaciones](F06-studio.md) | 6 | Constructor local |
| F07 | [Migración Excel](F07-data-excel.md) | 6 | CSV/XLSX primera hoja, local |
| F08 | [Fórmulas](F08-formula-engine.md) | 6 | parseMoney/multiplyMoney básicos |
| F09 | [Automatizaciones](F09-flow.md) | 6 | Transiciones locales |
| F10 | [Notificaciones](F10-notifications.md) | 6 | Pendiente |
| F11 | [Dashboards y reportes](F11-insights.md) | 6 | Conteos locales |
| F12 | [Operaciones](F12-operations.md) | 6 | Plantillas locales |
| F13 | [Académico](F13-academic.md) | 6 | Plantillas de horas y horarios |
| F14 | [Horarios](F14-scheduling.md) | 6 | Detección básica de conflictos |
| F15 | [Recursos humanos](F15-people.md) | 6 | Plantilla permisos |
| F16 | [Finanzas](F16-finance.md) | 6 | Plantillas y cálculo básico |
| F17 | [Activos](F17-assets.md) | 6 | Plantilla mantenimiento |
| F18 | [Calidad](F18-quality.md) | 6 | Plantilla de evidencias |
| F19 | [Integraciones](F19-connect.md) | 6 | Pendiente de APIs autorizadas |
| F20 | [IA](F20-assist.md) | 6 | Pendiente |
| F21 | [Suscripciones](F21-saas.md) | 6 | Modelo conceptual |
| F22 | [Rendimiento](F22-performance.md) | 6 | Sin mediciones |
| F23 | [Hardening](F23-security-review.md) | 6 | Sin auditoría acreditada |
| F24 | [Piloto](F24-pilot.md) | 6 | Bloqueado por institución |
| F25 | [Producción](F25-production.md) | 6 | Bloqueado por piloto/infraestructura |

Cada caso se marca aprobado únicamente tras ejecución. Si la evidencia solo cubre el prototipo, describirla como parcial; no trasladarla a una prueba productiva de servidor.
