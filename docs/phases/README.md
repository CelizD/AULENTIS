# Fases de AULENTIS — F00 a F25

Plan desglosado de implementación. Cada ficha incluye tareas numeradas, dependencias, entregables, criterios de aceptación y estado inicial. No se declara ninguna fase cerrada sin evidencias.

| Fase | Especificación | Estado inicial |
|---|---|---|
| F00 | [Especificaciones y descubrimiento](F00-especificaciones.md) | Borrador de especificación existente; validación institucional pendiente. |
| F01 | [Repositorio y arquitectura base](F01-arquitectura-base.md) | Parcial: configuración Next.js/TS, código inicial y CI subidos; lockfile y CI verificado pendientes. |
| F02 | [PostgreSQL y aislamiento](F02-base-datos.md) | Parcial: esquema SQL propuesto; no ejecutado ni conectado. |
| F03 | [Identidad, sesiones y permisos](F03-seguridad-identidad.md) | Pendiente: el prototipo no autentica usuarios. |
| F04 | [Administración institucional](F04-core-institucional.md) | Pendiente: las áreas de demo no son gestión real de instituciones. |
| F05 | [Sistema de diseño y accesibilidad](F05-design-system.md) | Parcial: layout responsive y CSS inicial; auditoría pendiente. |
| F06 | [Constructor de aplicaciones](F06-studio.md) | Parcial: formulario dinámico local con tipos básicos y plantillas. |
| F07 | [Importación y exportación de Excel](F07-data-excel.md) | Parcial: primera hoja XLSX/CSV, previsualización y exportación CSV local. |
| F08 | [Motor de fórmulas](F08-formula-engine.md) | Parcial: cálculo monetario en centavos y validaciones; no hay lenguaje general. |
| F09 | [Motor de automatización](F09-flow.md) | Parcial: transición local de envío, aprobación secuencial y rechazo. |
| F10 | [Notificaciones y recordatorios](F10-notifications.md) | Pendiente. |
| F11 | [Dashboards y reportes](F11-insights.md) | Parcial: métricas básicas locales de registros y estados. |
| F12 | [Operaciones administrativas](F12-operations.md) | Parcial: plantillas locales de solicitudes internas y compras. |
| F13 | [Gestión académica](F13-academic.md) | Parcial: plantillas de horas y horarios, sin catálogos relacionales. |
| F14 | [Optimización de horarios](F14-scheduling.md) | Parcial: detección local de pares en conflicto; no hay generador. |
| F15 | [Recursos humanos](F15-people.md) | Parcial: plantilla local de permisos; expedientes y políticas pendientes. |
| F16 | [Finanzas y compras](F16-finance.md) | Parcial: plantilla compras y calculadora docente; sin presupuestos persistentes. |
| F17 | [Activos e infraestructura](F17-assets.md) | Parcial: plantilla local de mantenimiento. |
| F18 | [Calidad y acreditaciones](F18-quality.md) | Parcial: plantilla local de evidencias e indicadores. |
| F19 | [Integraciones institucionales](F19-connect.md) | Pendiente: no se conocen APIs ni credenciales de CESUN. |
| F20 | [Asistente institucional](F20-assist.md) | Pendiente. |
| F21 | [Licencias y comercialización SaaS](F21-saas.md) | Pendiente: modelo comercial conceptual, precios sin validar. |
| F22 | [Rendimiento y escalabilidad](F22-performance.md) | Pendiente: metas propuestas, sin resultados medidos. |
| F23 | [Revisión integral de seguridad](F23-security-review.md) | Pendiente: política y borrador RLS no equivalen a auditoría. |
| F24 | [Piloto institucional](F24-pilot.md) | Bloqueada por autorización y requerimientos de la universidad. |
| F25 | [Producción y operación comercial](F25-production.md) | Bloqueada por piloto, infraestructura y aprobación legal. |

Orden: F00–F05 núcleo; F06–F12 MVP; F13–F19 módulos especializados; F20–F23 avanzada; F24–F25 piloto y producción. Las fases pueden solaparse cuando sus dependencias estén verificadas. El prototipo local existente no sustituye las implementaciones de servidor ni las pruebas.
