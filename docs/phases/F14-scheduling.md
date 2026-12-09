# F14 — Scheduling: generador y publicación de horarios

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F13; F17 para capacidad de espacios completa.  
**Situación comprobada / alcance actual:** Solo detección de pares en conflicto en demo, sin solver ni publicación.

## 01. Objetivo y alcance
Producir propuestas de horario factibles, explicables y revisables con un validador independiente.

**Incluye / límites:** Horarios académicos y reservas; no publicar automáticamente propuestas ni ocultar inviabilidad.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F13; F17 para capacidad de espacios completa).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** time_blocks, calendar_exceptions, rooms, room_capabilities, constraints, solver_jobs, schedule_versions, sessions, conflicts.

**Interfaces candidatas:** /scheduling/problems, /solve, /jobs, /validate, /versions, /publish; candidato OR-Tools en servicio aislado tras ADR. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Restricciones duras: docente, grupo y salón no simultáneos, capacidad/aptitud/disponibilidad; excepciones con autorización; publicación atómica con revisión esperada.

## 04. Work breakdown y aceptación por bloque
Los identificadores F14.01–F14.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F14.01 — Modelo del problema
- **RF-14.01 / prioridad:** Must.
- **Implementación:** Representar sesiones requeridas, duración, frecuencia, calendarios, aulas, equipo y ventanas docentes; normalizar unidades de tiempo.
- **Entregable:** Contrato de instancia y fixtures.
- **AT-F14.01:** Bloques invertidos, horas faltantes, recursos ajenos o capacidades desconocidas se diagnostican.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F14.02 — Restricciones y preferencias
- **RF-14.02 / prioridad:** Must.
- **Implementación:** Catalogar hard/soft, pesos acotados, prioridades y excepciones; definir función objetivo transparente.
- **Entregable:** Especificación solver y validador independiente.
- **AT-F14.02:** Ninguna penalización blanda compensa una violación dura; preferencias versionadas.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F14.03 — Solver y trabajos
- **RF-14.03 / prioridad:** Must.
- **Implementación:** Implementar adaptador de optimizador con timeout, cancelación, semilla/configuración registrada, límites de recursos y salida factible/infeasible/unknown.
- **Entregable:** Worker y API de trabajo.
- **AT-F14.03:** Timeout no se etiqueta como inviabilidad demostrada; no se publica solución sin validar.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F14.04 — Edición y conflictos
- **RF-14.04 / prioridad:** Must.
- **Implementación:** Calendario por grupo/docente/salón; arrastre con prevalidación y validación transaccional; explicar conflictos.
- **Entregable:** Editor de horario y servicio validate.
- **AT-F14.04:** Edición concurrente de revisión obsoleta devuelve 409; solapamientos se detectan por recurso.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F14.05 — Publicación y revisiones
- **RF-14.05 / prioridad:** Must.
- **Implementación:** Validar completitud y versión de restricciones, permisos, snapshots y publicación atómica; notificar cambios.
- **Entregable:** Estados draft/validated/published/superseded y reporte.
- **AT-F14.05:** Una propuesta parcial o con conflicto duro no se publica; histórico reproducible.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F14.06 — Pruebas de optimización
- **RF-14.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Fixtures pequeños factibles, imposibles, capacidad insuficiente, sesiones contiguas, excepciones, carga representativa; validar independiente.
- **Entregable:** Benchmark y E2E.
- **AT-F14.06:** AT-X12: cero conflictos duros en publicación, inviabilidad/timeout explicados y rollback seguro.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-14.01 | F14.01 | AT-F14.01: Modelo del problema | Pendiente |
| RF-14.02 | F14.02 | AT-F14.02: Restricciones y preferencias | Pendiente |
| RF-14.03 | F14.03 | AT-F14.03: Solver y trabajos | Pendiente |
| RF-14.04 | F14.04 | AT-F14.04: Edición y conflictos | Pendiente |
| RF-14.05 | F14.05 | AT-F14.05: Publicación y revisiones | Pendiente |
| RF-14.06 | F14.06 | AT-F14.06: Pruebas de optimización | Pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F14.01–F14.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F14.01 | — | — | No acreditado | Por asignar |
| F14.02 | — | — | No acreditado | Por asignar |
| F14.03 | — | — | No acreditado | Por asignar |
| F14.04 | — | — | No acreditado | Por asignar |
| F14.05 | — | — | No acreditado | Por asignar |
| F14.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
