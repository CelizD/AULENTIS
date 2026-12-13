# F09 — Flow: automatizaciones y aprobaciones

**AULENTIS · Plan de implementación v1.0 · Estado:** F09.01–F09.06 integrados sandbox; no cierre institucional.
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F03, F06, F08.  
**Situación comprobada / alcance actual:** Demo secuencial preexistente; F09.01 añade modelo versionado, validación y editor institucional autenticado en sandbox. F09.02 registra configuraciones versionadas y simula rutas sin efectos; F09.03 incorpora runs y tareas humanas transaccionales; F09.04 incorpora cola y workers internos sintéticos; F09.05 políticas, plazos y delegación; efectos externos pendientes.

## 01. Objetivo y alcance
Ejecutar procesos versionados y durables con responsables, decisiones, escalamiento y auditoría.

**Incluye / límites:** Workflows internos; no pagos ni acciones destructivas autónomas.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F03, F06, F08).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** workflow_definitions, workflow_versions, nodes, edges, runs, tasks, decisions, deadlines, outbox, dead_letters.

**Interfaces candidatas:** /workflows, /publish, /simulate, /runs, /tasks/{id}/approve|reject|delegate; estado draft→published; run pending/running/completed/failed/cancelled. F09.01 implementa listado, borrador, publicación e historial en sandbox; F09.02 implementa registro versionado y simulación; F09.03 runs, tareas, decisiones y bandeja; F09.04 cola durable y cancelación; F09.05 vencimientos y delegación temporal. Ver [workflow v1](../specifications/WORKFLOW_MODEL_V1.md).

**Reglas e invariantes:** Versiones inmutables; cada transición autorizada y transaccional; idempotencia por evento/acción; evitar autoaprobación según política; reintento no duplica efectos.

## 04. Work breakdown y aceptación por bloque
Los identificadores F09.01–F09.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F09.01 — Modelo y editor visual
- **RF-09.01 / prioridad:** Must.
- **Implementación:** Definir nodos inicio, condición, tarea, aprobación, acción, fin; aristas, rutas obligatorias y límites.
- **Entregable:** Esquema de workflow y editor visual.
- **AT-F09.01:** Publicación rechaza nodos huérfanos, ciclos no acotados y rutas sin salida.
- **Evidencia:** [issue #39](https://github.com/CelizD/AULENTIS/issues/39), [workflow v1](../specifications/WORKFLOW_MODEL_V1.md), migración 024, packages/domain/workflow.mjs, UI/auth, tests/workflow.test.mjs, integración PostgreSQL y prueba navegador CI. [Progreso](../progress/F09_FLOW.md). Integrado PR #40; CI main #157 aprobado.

### F09.02 — Disparadores y simulación
- **RF-09.02 / prioridad:** Must.
- **Implementación:** Registrar eventos por cambio, fecha o API; previsualizar condiciones y responsables sin efectos reales.
- **Entregable:** Simulador y catálogo de triggers.
- **AT-F09.02:** Simulación no envía correo ni cambia datos; condición inválida reporta error.
- **Evidencia:** [issue #41](https://github.com/CelizD/AULENTIS/issues/41), [contrato de simulación v1](../specifications/WORKFLOW_SIMULATION_V1.md), migración 025, tests/workflow-simulation.test.mjs, apps/api/tests/workflow-simulation.integration.mjs. [Progreso](../progress/F09_FLOW.md). Integrado PR #42; CI #158/#159 aprobados.

### F09.03 — Transiciones y asignaciones
- **RF-09.03 / prioridad:** Must.
- **Implementación:** Crear run/task y resolver permisos, responsables, revisión y políticas de separación; decisiones auditadas.
- **Entregable:** Servicio transaccional, UI bandeja de tareas.
- **AT-F09.03:** Aprobador no asignado o actor que incumple segregación recibe 403; dos decisiones simultáneas no duplican.
- **Evidencia:** [issue #43](https://github.com/CelizD/AULENTIS/issues/43), [ejecución v1](../specifications/WORKFLOW_EXECUTION_V1.md), migración 026, tests/workflow-execution.test.mjs, apps/api/tests/workflow-runs.integration.mjs; [Progreso](../progress/F09_FLOW.md). PR #44 integrado; CI #163/#164 aprobados.

### F09.04 — Workers y tolerancia a fallos
- **RF-09.04 / prioridad:** Must.
- **Implementación:** Outbox, cola, lease, reintentos con backoff, dead-letter, idempotency key, cancelación segura.
- **Entregable:** Worker, métricas y runbook de reintentos.
- **AT-F09.04:** Caída entre DB y entrega recupera tarea; reintento conserva un único efecto observable.
- **Evidencia:** [acciones v1](../specifications/WORKFLOW_ACTIONS_V1.md), migración 027, tests/workflow-execution.test.mjs y apps/api/tests/workflow-actions.integration.mjs; PR #45 integrado, CI #166/#167 aprobados.

### F09.05 — Vencimientos y delegación
- **RF-09.05 / prioridad:** Must.
- **Implementación:** Calendarios, SLA, expiración, delegación temporal auditada y escalamiento; gestionar rechazo y devolución.
- **Entregable:** Políticas versionadas y tareas programadas.
- **AT-F09.05:** Delegación caducada no autoriza; escalamiento ocurre una vez por vencimiento.
- **Evidencia:** [vencimientos v1](../specifications/WORKFLOW_DEADLINES_V1.md), migración 028, apps/api/tests/workflow-deadlines.integration.mjs; PR #46 integrado, CI #169/#170 aprobados.

### F09.06 — Ejecución integral
- **RF-09.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Probar solicitud compra con aprobación Jefatura/Finanzas, rechazo, reenvío, timeout, concurrencia y auditoría.
- **Entregable:** E2E, pruebas de carreras y acta.
- **AT-F09.06:** AT-X06: estado, decisiones, actor y versión coherentes; ninguna ejecución queda sin rastreo.
- **Evidencia:** [acta candidata F09](../progress/F09_CLOSURE_CANDIDATE.md), apps/api/tests/workflow-integrated.integration.mjs; HTTP + PostgreSQL + worker, causas de transición visibles al admin. PR #47 integrado; CI #172/#173 aprobados. CI main #174 aprobado; aceptación institucional pendiente.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-09.01 | F09.01 | AT-F09.01: Modelo y editor visual | PR #40 integrado; CI main #157 aprobado |
| RF-09.02 | F09.02 | AT-F09.02: Disparadores y simulación | PR #42 integrado; CI #158/#159 aprobados |
| RF-09.03 | F09.03 | AT-F09.03: Transiciones y asignaciones | PR #44 integrado; CI #163/#164 aprobados |
| RF-09.04 | F09.04 | AT-F09.04: Workers y tolerancia a fallos | PR #45 integrado; CI #166/#167 aprobados |
| RF-09.05 | F09.05 | AT-F09.05: Vencimientos y delegación | PR #46 integrado; CI #169/#170 aprobados |
| RF-09.06 | F09.06 | AT-F09.06: Ejecución integral | PR #47 integrado; CI #172/#173 aprobados; acta pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F09.01–F09.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F09.01 | PR #40 / main 63a6718 | Unitarias, PostgreSQL, navegador CI | Integrado; CI #157 aprobado | Ingeniería |
| F09.02 | PR #42 / main 9b23ee3 | Unitarias, PostgreSQL, navegador y CI completo | Integrado; CI #158/#159 aprobados | Ingeniería |
| F09.03 | PR #44 / main c1a4920 | Unitarias, PostgreSQL, concurrencia, formulario, guard/atomicidad | Integrado; CI #163/#164 aprobados | Ingeniería |
| F09.04 | PR #45 / main 399b96c | Unitarias, PostgreSQL, recuperación, fencing, retry, cancelación | Integrado; CI #166/#167 aprobados | Ingeniería |
| F09.05 | PR #46 / main d843e9f | PostgreSQL, expiración, delegación, revocación, concurrencia | Integrado; CI #169/#170 aprobados | Ingeniería |
| F09.06 | PR #47 / main 0f02f0e | E2E HTTP + DB + worker; carrera y causa durable; [acta candidata](../progress/F09_CLOSURE_CANDIDATE.md) | Integrado sandbox; sin cierre institucional | Ingeniería |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
