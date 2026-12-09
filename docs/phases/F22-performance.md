# F22 — Performance: capacidad, resiliencia y observabilidad

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F11, F19, F21.  
**Situación comprobada / alcance actual:** Metas preliminares; no benchmark ni SLO acreditado.

## 01. Objetivo y alcance
Medir y optimizar la plataforma con cargas representativas y objetivos acordados, sin confundir estimaciones con resultados.

**Incluye / límites:** API, DB, workers, imports, reportes y frontend; pruebas en staging con datos sintéticos.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F11, F19, F21).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** telemetry, request metrics, queue metrics, query plans, load fixtures, SLO dashboards, alerts.

**Interfaces candidatas:** /health/live, /health/ready, métricas protegidas, tracing con requestId; planes de carga reproducibles. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Sin PII en métricas/logs; fijar mezcla de carga y hardware; cache key incluye tenant/scope; degradación controlada; resultados reproducibles.

## 04. Work breakdown y aceptación por bloque
Los identificadores F22.01–F22.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F22.01 — SLO y escenarios
- **RF-22.01 / prioridad:** Must.
- **Implementación:** Aprobar perfil de usuarios, volumen y mezcla de tráfico; p95 candidato <500 ms para API habitual y 500 concurrentes a validar.
- **Entregable:** Plan de carga, umbrales y entorno documentado.
- **AT-F22.01:** Cada umbral especifica operación, volumen, duración, hardware y errores permitidos.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F22.02 — Baseline y telemetría
- **RF-22.02 / prioridad:** Must.
- **Implementación:** Instrumentar latencias, errores, saturación, DB locks, colas y imports; correlación de trazas y alertas.
- **Entregable:** Dashboards y prueba baseline.
- **AT-F22.02:** Medición identifica cuello de botella sin registrar datos privados.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F22.03 — DB y caché
- **RF-22.03 / prioridad:** Must.
- **Implementación:** Revisar índices y EXPLAIN, paginación, N+1, transacciones y TTL; caché scope-aware.
- **Entregable:** Cambios medidos y comparación antes/después.
- **AT-F22.03:** Cache no filtra datos entre tenants; optimización conserva resultados exactos.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F22.04 — Workers e importaciones
- **RF-22.04 / prioridad:** Must.
- **Implementación:** Probar lotes, límites, backpressure, concurrencia, prioridad, cancelación y reintentos bajo saturación.
- **Entregable:** Benchmark de trabajos y reporte.
- **AT-F22.04:** Carga pesada no deja API interactiva sin respuesta; no pierde ni duplica trabajos.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F22.05 — Resiliencia y capacidad
- **RF-22.05 / prioridad:** Must.
- **Implementación:** Simular caídas controladas, recuperación, picos, degradación y consumo de CPU/memoria/DB; definir escala y presupuesto.
- **Entregable:** Informe stress/soak y plan de capacidad.
- **AT-F22.05:** Sistema se recupera dentro del objetivo acordado o registra desviación con plan.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F22.06 — Cierre de rendimiento
- **RF-22.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Repetir pruebas con versión candidata y guardar comandos, dataset, hardware y percentiles; revisión de costos.
- **Entregable:** Reporte reproducible y acta.
- **AT-F22.06:** AT-X18: SLO aprobados medidos; desviaciones críticas bloquean piloto.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-22.01 | F22.01 | AT-F22.01: SLO y escenarios | Pendiente |
| RF-22.02 | F22.02 | AT-F22.02: Baseline y telemetría | Pendiente |
| RF-22.03 | F22.03 | AT-F22.03: DB y caché | Pendiente |
| RF-22.04 | F22.04 | AT-F22.04: Workers e importaciones | Pendiente |
| RF-22.05 | F22.05 | AT-F22.05: Resiliencia y capacidad | Pendiente |
| RF-22.06 | F22.06 | AT-F22.06: Cierre de rendimiento | Pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F22.01–F22.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F22.01 | — | — | No acreditado | Por asignar |
| F22.02 | — | — | No acreditado | Por asignar |
| F22.03 | — | — | No acreditado | Por asignar |
| F22.04 | — | — | No acreditado | Por asignar |
| F22.05 | — | — | No acreditado | Por asignar |
| F22.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
