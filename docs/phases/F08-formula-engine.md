# F08 — Motor de fórmulas y reglas de cálculo

**AULENTIS · Plan de implementación v1.0 · Estado:** F08.01–06 integrados a main, CI #154 aprobado; fase no cerrada.
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F06, F07.  
**Situación comprobada / alcance actual:** Existe parseMoney/multiplyMoney básico; F08.01 integrado y CI main #137 aprobado; F08.02 integrado a main, primitivas Money/Decimal exactas y políticas versionadas (PR #30, CI #138/#139 aprobados); F08.03 grafo e invalidación selectiva integrado (PR #32, CI #141/#142 aprobados); F08.04 evaluador puro integrado (PR #34, CI #144/#145 aprobados); F08.05 publicación y recálculo persistente integrado (PR #36, CI #147/#148 aprobados); F08.06 paridad sintética integrada a main, CI #154 aprobado, aceptación institucional bloqueada.

## 01. Objetivo y alcance
Ejecutar cálculos reproducibles y explicables equivalentes a las reglas aprobadas en las hojas de cálculo.

**Incluye / límites:** Operadores y funciones deterministas; no JavaScript arbitrario, macros ni llamadas externas.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F06, F07).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** formula_definitions, formula_versions, dependency_edges, calculation_runs, calculation_errors.

**Interfaces candidatas:** /formulas/validate, /evaluate, /publish, /recalculate; AST tipado, inputs y salida con versión y precisión. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Sin eval/Function; ciclos rechazados; moneda en unidades menores con código ISO; precisión decimal explícita; errores no se convierten a cero.

## 04. Work breakdown y aceptación por bloque
Los identificadores F08.01–F08.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F08.01 — Lenguaje y tipos
- **RF-08.01 / prioridad:** Must.
- **Implementación:** Definir AST con literales, referencias, aritmética, comparación, IF, SUM/ROUND y funciones permitidas; gramática y límites.
- **Entregable:** Especificación y parser/validador.
- **AT-F08.01:** Operador no permitido, referencia desconocida y AST profundo se rechazan.
- **Evidencia:** [issue #27](https://github.com/CelizD/AULENTIS/issues/27), [DSL v1](../specifications/FORMULA_LANGUAGE_V1.md), packages/domain/formula.mjs y .d.mts, tests/formula.test.mjs y tests/formula-contract.typecheck.mts; PR #28, CI #135/#136 aprobados; integrado a main cd55ce1 por autorización explícita; CI main #137 aprobado.

### F08.02 — Dinero y precisión
- **RF-08.02 / prioridad:** Must.
- **Implementación:** Definir decimal exacto y reglas de redondeo por dominio, moneda explícita y no mezcla sin conversión aprobada.
- **Entregable:** Money/Decimal del dominio y casos de frontera.
- **AT-F08.02:** 0.1+0.2 monetario exacto; exceso de precisión o mezcla MXN/USD devuelve error.
- **Evidencia:** [issue #29](https://github.com/CelizD/AULENTIS/issues/29), [precisión v1](../specifications/FORMULA_PRECISION_V1.md), packages/domain/precision.mjs y .d.mts, tests/precision.test.mjs y tests/precision-contract.typecheck.mts; PR #30 CI #138/#139 aprobados, integrado a main b762121 por autorización explícita; CI main #140 aprobado.

### F08.03 — Dependencias
- **RF-08.03 / prioridad:** Must.
- **Implementación:** Construir grafo, orden topológico, validación de ciclos y dependencias de versión; invalidación selectiva.
- **Entregable:** Compilador y pruebas de grafos.
- **AT-F08.03:** Ciclo directo/indirecto detectado; cambios recalculan solo dependientes.
- **Evidencia:** [issue #31](https://github.com/CelizD/AULENTIS/issues/31), [grafo v1](../specifications/FORMULA_GRAPH_V1.md), packages/domain/formula-graph.mjs y .d.mts, tests/formula-graph.test.mjs y tests/formula-graph-contract.typecheck.mts; PR #32, CI #141/#142 aprobados; integrado a main e0ddcc5; CI main #143 aprobado.

### F08.04 — Evaluación y errores
- **RF-08.04 / prioridad:** Must.
- **Implementación:** Evaluador puro con presupuesto de operaciones, división cero y null explícitos; explicar entradas y resultado.
- **Entregable:** Evaluador y errores tipados.
- **AT-F08.04:** Mismas entradas/versiones producen mismo resultado; límite de operaciones interrumpe evaluación segura.
- **Evidencia:** [issue #33](https://github.com/CelizD/AULENTIS/issues/33), [evaluador v1](../specifications/FORMULA_EVALUATOR_V1.md), packages/domain/formula-evaluator.mjs y .d.mts, tests/formula-evaluator.test.mjs (11/11) y tests/formula-evaluator-contract.typecheck.mts; PR #34, CI #144/#145 aprobados; integrado a main 75f9d3f; CI main #146 aprobado.

### F08.05 — Publicación y recalculación
- **RF-08.05 / prioridad:** Must.
- **Implementación:** Versionar fórmulas, conservar snapshots, recalcular por trabajo idempotente con revisión y reporte de diferencias.
- **Entregable:** API, worker y UI de explicación.
- **AT-F08.05:** Publicación nueva no sobrescribe resultados históricos; lote interrumpido se reanuda sin duplicar.
- **Evidencia:** [issue #35](https://github.com/CelizD/AULENTIS/issues/35), [publicación v1](../specifications/FORMULA_PUBLICATION_V1.md), migración 023, servicio formula-calculations, API/worker/UI, tests/formula-publication.test.mjs y apps/api/tests/formula-publication.integration.mjs; PR #36 CI #147/#148 aprobados; integrado a main 58ac940 por autorización explícita; CI main #151 aprobado.

### F08.06 — Paridad y aceptación
- **RF-08.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Comparar fixtures anonimizados aprobados y ejemplos sintéticos de pago docente, totales y porcentajes.
- **Entregable:** Golden tests y reporte de discrepancias.
- **AT-F08.06:** AT-X05: resultados coinciden con reglas aprobadas; discrepancia no explicada bloquea cierre.
- **Evidencia:** [issue #37](https://github.com/CelizD/AULENTIS/issues/37), [paridad v1](../specifications/FORMULA_PARITY_V1.md), tests/formula-parity.test.mjs, apps/api/tests/formula-parity.integration.mjs, fixtures y reporte CI; 43 salidas: 34 coinciden, 9 explicadas, 0 inesperadas; 5/5 salvaguardas. [Acta candidata](../progress/F08_CLOSURE_CANDIDATE.md). CI #152/#153 y main #154 aprobados; aceptación institucional pendiente.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-08.01 | F08.01 | AT-F08.01: Lenguaje y tipos | Aprobado CI PR #28, integrado a main |
| RF-08.02 | F08.02 | AT-F08.02: Dinero y precisión | Aprobado CI PR #30, integrado a main |
| RF-08.03 | F08.03 | AT-F08.03: Dependencias | Aprobado CI PR #32, integrado a main |
| RF-08.04 | F08.04 | AT-F08.04: Evaluación y errores | Aprobado CI PR #34, integrado a main |
| RF-08.05 | F08.05 | AT-F08.05: Publicación y recalculación | PR #36 CI #147/#148 aprobados; integrado a main |
| RF-08.06 | F08.06 | AT-F08.06: Paridad y aceptación | PR #38 integrado, CI #152/#153/#154 aprobados; aceptación institucional bloqueada |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F08.01–F08.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F08.01 | PR #28 / cd55ce1 | CI #135/#136/#137 | Aprobado sandbox, integrado a main | Ingeniería |
| F08.02 | PR #30 / b762121 | CI #138/#139 | Integrado a main, CI #140 aprobado | Ingeniería |
| F08.03 | PR #32 / e0ddcc5 | CI #141/#142 | Integrado a main, CI #143 aprobado | Ingeniería |
| F08.04 | PR #34 / 75f9d3f | CI #144/#145 | Integrado a main, CI #146 aprobado | Ingeniería |
| F08.05 | PR #36 / 58ac940 | CI #147/#148 | Integrado a main; CI #151 aprobado | Ingeniería |
| F08.06 | PR #38 / ac40e2d | CI #152/#153/#154, golden 43, 5 salvaguardas, suite DB, reporte | Integrado; aceptación bloqueada | Ingeniería y dominio |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
