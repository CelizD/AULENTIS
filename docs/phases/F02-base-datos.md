# F02 — Persistencia PostgreSQL y multiinstitución

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F01.  
**Situación comprobada / alcance actual:** Implementación en rama F02: migraciones numeradas, roles, repositorio y recuperación sintética; pendiente CI y acta.

## 01. Objetivo y alcance
Crear la fundación de datos con aislamiento verificable por institución y claves que impidan relaciones cruzadas.

**Incluye / límites:** Datos base, migraciones y RLS. No exponer PostgreSQL directamente al navegador.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F01).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** institutions, campuses, departments, memberships, applications, app_versions, records, audit_events, outbox; índices compuestos y revisión de grants.

**Interfaces candidatas:** Contexto transaccional de tenant derivado de identidad verificada; repositorios parametrizados; migraciones up y estrategia de rollback. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Toda entidad tenant-scoped incluye institution_id; referencias cruzadas usan claves compuestas; runtime no es propietario ni BYPASSRLS; RLS no reemplaza autorización de dominio.

## 04. Work breakdown y aceptación por bloque
Los identificadores F02.01–F02.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F02.01 — Migraciones por dominio
- **RF-02.01 / prioridad:** Must.
- **Implementación:** Definir orden, constraints NOT NULL/UNIQUE/CHECK, FK compuestas, índices y tiempos; trasladar borrador SQL a migraciones numeradas.
- **Entregable:** DDL versionado y ERD.
- **AT-F02.01:** Base vacía migra en orden; segunda ejecución del gestor no reaplica ni corrompe.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: implementado, CI aprobado; alcance sintético.

### F02.02 — Instituciones y jerarquía
- **RF-02.02 / prioridad:** Must.
- **Implementación:** Modelar institución, campus, unidad, membresía y estado; claves naturales por tenant y restricciones de pertenencia.
- **Entregable:** Esquema base y datos sintéticos A/B.
- **AT-F02.02:** FK impide asociar un registro de A con campus B; nombres repetidos en tenants distintos son válidos.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: implementado, CI aprobado; alcance sintético.

### F02.03 — RLS y permisos mínimos
- **RF-02.03 / prioridad:** Must.
- **Implementación:** Crear roles migrador/runtime/lectura; políticas deny-by-default, FORCE RLS donde aplique y contexto por transacción; no usar dueño en API.
- **Entregable:** SQL de políticas, matriz grants y fixture de roles.
- **AT-F02.03:** Sin contexto no se lee ni escribe; SELECT/INSERT/UPDATE/DELETE cruzados fallan; conexión reutilizada no conserva contexto.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: implementado, CI aprobado; alcance sintético.

### F02.04 — Transacciones y concurrencia
- **RF-02.04 / prioridad:** Must.
- **Implementación:** Introducir control de revisión, idempotencia, restricciones únicas, transacciones y outbox; documentar bloqueo y aislamiento.
- **Entregable:** Pruebas de carreras y repositorios de acceso.
- **AT-F02.04:** Dos escrituras incompatibles no generan duplicados; rollback revierte datos y evento juntos.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: implementado, CI aprobado; alcance sintético.

### F02.05 — Auditoría y retención base
- **RF-02.05 / prioridad:** Must.
- **Implementación:** Proteger auditoría contra UPDATE/DELETE del runtime; registrar actor, tenant, acción y correlación sin payload sensible.
- **Entregable:** Tabla, permisos, política de retención candidata.
- **AT-F02.05:** Runtime no modifica auditoría histórica; registro fallido no divulga contenido sensible.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: implementado, CI aprobado; alcance sintético.

### F02.06 — Migración y recuperación
- **RF-02.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Ejecutar migración desde cero y upgrade con fixtures; backup y restauración en ambiente aislado; documentar reversión por migración.
- **Entregable:** Logs SQL, hash de migraciones y reporte restore.
- **AT-F02.06:** AT-X01 y AT-X09 pasan con dos tenants; recuentos y claves restauradas coinciden.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: implementado, CI aprobado; alcance sintético.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-02.01 | F02.01 | AT-F02.01: Migraciones por dominio | PASS sintético |
| RF-02.02 | F02.02 | AT-F02.02: Instituciones y jerarquía | PASS sintético |
| RF-02.03 | F02.03 | AT-F02.03: RLS y permisos mínimos | PASS sintético |
| RF-02.04 | F02.04 | AT-F02.04: Transacciones y concurrencia | PASS sintético |
| RF-02.05 | F02.05 | AT-F02.05: Auditoría y retención base | PASS sintético |
| RF-02.06 | F02.06 | AT-F02.06: Migración y recuperación | PASS sintético |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F02.01–F02.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F02.01 | PR #10 / c42b2af | packages/database/tests; pnpm test:db | CI aprobado; alcance sintético | Ingeniería |
| F02.02 | PR #10 / c42b2af | packages/database/tests; pnpm test:db | CI aprobado; alcance sintético | Ingeniería |
| F02.03 | PR #10 / c42b2af | packages/database/tests; pnpm test:db | CI aprobado; alcance sintético | Ingeniería |
| F02.04 | PR #10 / c42b2af | packages/database/tests; pnpm test:db | CI aprobado; alcance sintético | Ingeniería |
| F02.05 | PR #10 / c42b2af | packages/database/tests; pnpm test:db | CI aprobado; alcance sintético | Ingeniería |
| F02.06 | PR #10 / c42b2af | packages/database/tests; pnpm test:db | CI aprobado; alcance sintético | Ingeniería |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.

## Evidencia posterior a integración
[Acta técnica F02](../progress/F02_PERSISTENCE.md). PR #10 fusionado a main; CI de main 48304049356 aprobado.
