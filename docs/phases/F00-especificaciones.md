# F00 — Gobierno del producto y especificaciones

**AULENTIS · Plan de implementación v1.0 · Estado:** cierre interno aprobado por propietario; efectivo tras CI de main. Validación institucional pendiente.
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** Ninguna.  
**Situación comprobada / alcance actual:** Borradores existentes de Master Specification, arquitectura, seguridad y roadmap; ninguna validación de CESUN.

## 01. Objetivo y alcance
Fijar el alcance del producto y distinguir los requisitos validados de las hipótesis de automatización para universidades.

**Incluye / límites:** Documentación y decisiones; no desplegar, adquirir licencias ni acceder a datos reales.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (Ninguna).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** Inventario de procesos, catálogo RF/BR/AT, ADR, matriz de riesgos y responsables.

**Interfaces candidatas:** No hay API operativa. Contratos: ficha AS-IS/TO-BE, clasificación de datos, matriz RACI, acta de aprobación. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Cada requisito tiene propietario, origen, prioridad y criterio medible; un requisito de CESUN solo se considera confirmado con aprobación explícita; cambios de alcance actualizan trazabilidad y pruebas.

## 04. Work breakdown y aceptación por bloque
Los identificadores F00.01–F00.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F00.01 — Discovery y archivos Excel
- **RF-00.01 / prioridad:** Must.
- **Implementación:** Documentar fuentes, hojas, fórmulas/macros, claves, volúmenes, responsables, periodicidad, excepciones, aprobaciones y tiempos; pedir muestras anonimizadas.
- **Entregable:** Inventario AS-IS y diagramas TO-BE; campos pendientes marcados.
- **AT-F00.01:** Seleccionar un proceso ficticio y comprobar que cada columna, cálculo, decisión y salida tiene dueño y criterio.
- **Evidencia:** Ficha ficticia AS-IS/TO-BE, columnas, cálculo y decisión; fixture probado. Discovery externo pendiente. [Acta F00](../progress/F00_GOVERNANCE.md).

### F00.02 — Alcance y prioridades
- **RF-00.02 / prioridad:** Must.
- **Implementación:** Clasificar Must/Should/Could; definir demo, MVP interno, piloto y V1; separar sistemas existentes de futuros módulos.
- **Entregable:** PRD con exclusiones: nómina, calificaciones oficiales, contabilidad y pagos reales hasta validación.
- **AT-F00.02:** Todo Must enlaza a una fase, regla y caso AT; ningún supuesto aparece como hecho.
- **Evidencia:** PRD y 156 RF/AT, 40 BR comprobados; prioridades y responsables por rol. [Acta F00](../progress/F00_GOVERNANCE.md).

### F00.03 — Decisiones técnicas
- **RF-00.03 / prioridad:** Must.
- **Implementación:** Revisar monorepo, backend, PostgreSQL, OIDC, colas, objetos, fórmula, solver, IA y licencias; registrar alternativas y reversibilidad.
- **Entregable:** Registro ADR con estados propuesto/aprobado/rechazado.
- **AT-F00.03:** Cada elección estructural tiene justificación, riesgo, prueba de viabilidad y responsable.
- **Evidencia:** Registro ADR aprobado como baseline interno; viabilidad futura condicionada. [Acta F00](../progress/F00_GOVERNANCE.md).

### F00.04 — Privacidad y riesgos
- **RF-00.04 / prioridad:** Must.
- **Implementación:** Identificar categorías de datos, responsables del tratamiento, consentimiento/base aplicable, retención, transferencias, permisos y requisitos jurídicos por confirmar.
- **Entregable:** Inventario y evaluación de riesgos; plan de revisión legal.
- **AT-F00.04:** Datos sensibles o reales excluidos de ambientes demo; riesgos críticos tienen bloqueo explícito.
- **Evidencia:** Clasificación y bloqueos explícitos; revisión legal antes de operación real. [Acta F00](../progress/F00_GOVERNANCE.md).

### F00.05 — Contratos y requisitos cruzados
- **RF-00.05 / prioridad:** Must.
- **Implementación:** Definir identificadores, ciclo de vida, moneda, fechas, errores, idempotencia, auditoría, permisos y compatibilidad.
- **Entregable:** Especificaciones funcionales, API, datos, seguridad, pruebas y trazabilidad.
- **AT-F00.05:** Revisión de consistencia detecta contradicciones entre contratos; cada regla tiene prueba.
- **Evidencia:** Revisión de convenciones y consistencia RF/BR/AT; pruebas ejecutadas. [Acta F00](../progress/F00_GOVERNANCE.md).

### F00.06 — Puerta de gobierno
- **RF-00.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Revisión con producto, arquitectura, seguridad y dueños de proceso; registrar diferencias, responsables y acta.
- **Entregable:** Acta F00 y lista de pendientes no bloqueantes aprobados.
- **AT-F00.06:** F00 no cierra sin decisiones críticas y alcance aprobado; ausencia de cliente bloquea validación institucional.
- **Evidencia:** Aprobación explícita del propietario; solo alcance interno; piloto bloqueado. [Acta F00](../progress/F00_GOVERNANCE.md).

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-00.01 | F00.01 | AT-F00.01: Discovery y archivos Excel | Aprobado interno |
| RF-00.02 | F00.02 | AT-F00.02: Alcance y prioridades | Aprobado interno |
| RF-00.03 | F00.03 | AT-F00.03: Decisiones técnicas | Aprobado interno |
| RF-00.04 | F00.04 | AT-F00.04: Privacidad y riesgos | Aprobado interno |
| RF-00.05 | F00.05 | AT-F00.05: Contratos y requisitos cruzados | Aprobado interno |
| RF-00.06 | F00.06 | AT-F00.06: Puerta de gobierno | Aprobado interno |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [x] Bloques F00.01–F00.06 implementados y trazados.
- [x] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [x] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en main (condición automática de efectividad de cierre); rollback y soporte documentados.
- [x] Acta aprobada por propietario para alcance interno; revisión técnica documentada. No se atribuyen firmas independientes ni se aceptan riesgos críticos para operación real.

## 08. Registro de evidencias

[Acta F00](../progress/F00_GOVERNANCE.md). Cierre limitado al producto interno sintético; no implica validación institucional.
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F00.01 | PR #9 | Acta F00 / governance.test.mjs | Aprobado interno | Producto/ingeniería |
| F00.02 | PR #9 | Acta F00 / governance.test.mjs | Aprobado interno | Producto/ingeniería |
| F00.03 | PR #9 | Acta F00 / governance.test.mjs | Aprobado interno | Producto/ingeniería |
| F00.04 | PR #9 | Acta F00 / governance.test.mjs | Aprobado interno | Producto/ingeniería |
| F00.05 | PR #9 | Acta F00 / governance.test.mjs | Aprobado interno | Producto/ingeniería |
| F00.06 | PR #9 | Acta F00 / governance.test.mjs | Aprobado interno | Producto/ingeniería |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
