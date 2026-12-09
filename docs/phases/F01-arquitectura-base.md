# F01 — Repositorio, arquitectura base y CI

**AULENTIS · Plan de implementación v1.0 · Estado:** candidata técnica; fase no cerrada.
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F00 (decisiones técnicas de fundación).  
**Situación comprobada / alcance actual:** Existe una aplicación Next.js local, seis pruebas de motor y CI inicial verde en main 61f8790; no hay lockfile ni monorepo ni API productiva.

## 01. Objetivo y alcance
Establecer un entorno reproducible que permita migrar el prototipo a una aplicación modular, sin perder su funcionalidad demostrativa.

**Incluye / límites:** Fundación técnica; conservar demo bajo entorno explícito; sin habilitar datos reales.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F00 (decisiones técnicas de fundación)).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** apps/web, apps/api, apps/worker, packages/contracts, packages/domain, packages/database, packages/ui; infraestructura y pruebas.

**Interfaces candidatas:** Health/live y health/ready sin exponer secretos; contrato de error con code, requestId y detalles seguros; comandos dev/lint/typecheck/test/build. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Una sola fuente de contratos; variables validadas al inicio; dependencias fijadas; CI no omite fallos ni permite secretos en logs.

## 04. Work breakdown y aceptación por bloque
Los identificadores F01.01–F01.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F01.01 — Estructura modular
- **RF-01.01 / prioridad:** Must.
- **Implementación:** Crear workspaces y límites de dependencias; separar dominio, UI, API y workers; migrar demo sin alterar comportamiento.
- **Entregable:** Monorepo pnpm, guía de carpetas y ADR de migración.
- **AT-F01.01:** Instalación limpia desde checkout; importar paquetes sin ciclos ni dependencias servidor en cliente.
- **Evidencia:** Instalación congelada y graph check aprobados; checkout CI pendiente. Ver acta F01.

### F01.02 — Toolchain reproducible
- **RF-01.02 / prioridad:** Must.
- **Implementación:** Fijar Node 22 y gestor, lockfile, TS estricto, lint, formateo y scripts raíz; revisar compatibilidad y licencias.
- **Entregable:** Lockfile versionado y configuración compartida.
- **AT-F01.02:** Instalación congelada, lint y typecheck reproducibles en máquina limpia.
- **Evidencia:** Node 22.22.0/pnpm 10.28.2; lint, typecheck, formato aprobados. Ver acta F01.

### F01.03 — Contratos base
- **RF-01.03 / prioridad:** Must.
- **Implementación:** Definir identificadores, errores, paginación, dinero en unidades menores, instantes ISO, eventos e idempotencia.
- **Entregable:** Paquete contracts con esquemas validables y pruebas.
- **AT-F01.03:** Contratos inválidos se rechazan; no se devuelven stack traces ni datos internos.
- **Evidencia:** Pruebas negativas de contratos y HTTP aprobadas. Ver acta F01.

### F01.04 — Ambientes e infraestructura
- **RF-01.04 / prioridad:** Must.
- **Implementación:** Crear Docker Compose local, configuración validada, health checks y servicio de almacenamiento/cola solo cuando se necesite.
- **Entregable:** Contenedores y .env.example sin secretos; runbook local.
- **AT-F01.04:** Arranque y apagado limpios; readiness falla cuando una dependencia requerida no está disponible.
- **Evidencia:** Readiness 503, rechazo modo no demo y apagado local aprobados; Compose pendiente CI. Ver acta F01.

### F01.05 — Pipeline y suministro
- **RF-01.05 / prioridad:** Must.
- **Implementación:** CI con instalación congelada, unitarias, integración mínima, lint, typecheck, build, auditoría de dependencias y artefactos; PR sin privilegios de producción.
- **Entregable:** Workflows, política de rama y revisión de licencias.
- **AT-F01.05:** Pipeline falla ante test deliberadamente roto; ningún paso de seguridad se silencia.
- **Evidencia:** Control negativo aprobado; auditoría sin altas/críticas; una moderada; CI pendiente. Ver acta F01.

### F01.06 — Observabilidad y cierre
- **RF-01.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Propagar requestId, logs estructurados con redacción, smoke web/API y documentar rollback.
- **Entregable:** Runbook, reporte CI y acta técnica.
- **AT-F01.06:** Build y smoke pasan en el SHA final; revisión demuestra que demo no usa backend real por accidente.
- **Evidencia:** Build, smoke y revisión demo aprobados localmente; SHA final pendiente CI. Ver acta F01.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-01.01 | F01.01 | AT-F01.01: Estructura modular | Local aprobado; CI pendiente |
| RF-01.02 | F01.02 | AT-F01.02: Toolchain reproducible | Local aprobado; CI pendiente |
| RF-01.03 | F01.03 | AT-F01.03: Contratos base | Local aprobado; CI pendiente |
| RF-01.04 | F01.04 | AT-F01.04: Ambientes e infraestructura | Parcial; CI/Compose pendiente |
| RF-01.05 | F01.05 | AT-F01.05: Pipeline y suministro | Parcial; CI/Compose pendiente |
| RF-01.06 | F01.06 | AT-F01.06: Observabilidad y cierre | Local aprobado; CI pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [x] Bloques F01.01–F01.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias

[Acta técnica y runbook F01](../progress/F01_FOUNDATION.md). Issues #3–#8. La aprobación de F00 permanece pendiente; no se considera liberación.
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F01.01 | Issue #3 / rama feat/f01-foundation | Acta F01 | Local aprobado | Ingeniería; aceptación pendiente |
| F01.02 | Issue #4 / rama feat/f01-foundation | Acta F01 | Local aprobado | Ingeniería; aceptación pendiente |
| F01.03 | Issue #5 / rama feat/f01-foundation | Acta F01 | Local aprobado | Ingeniería; aceptación pendiente |
| F01.04 | Issue #6 / rama feat/f01-foundation | Acta F01 | Parcial; CI pendiente | Ingeniería; aceptación pendiente |
| F01.05 | Issue #7 / rama feat/f01-foundation | Acta F01 | Parcial; CI pendiente | Ingeniería; aceptación pendiente |
| F01.06 | Issue #8 / rama feat/f01-foundation | Acta F01 | Local aprobado | Ingeniería; aceptación pendiente |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
