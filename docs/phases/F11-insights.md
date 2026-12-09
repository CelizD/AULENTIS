# F11 — Insights: dashboards y reportes

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F06–F10.  
**Situación comprobada / alcance actual:** Dashboard local de conteos; no hay definiciones versionadas ni reportes de servidor.

## 01. Objetivo y alcance
Proporcionar indicadores reproducibles, explicables y limitados por el ámbito de consulta.

**Incluye / límites:** Consultas autorizadas, exportaciones y dashboards; no predicciones no verificadas.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F06–F10).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** metric_definitions, metric_versions, dashboards, widgets, report_jobs, report_snapshots.

**Interfaces candidatas:** /metrics, /dashboards, /reports/run, /exports; filtros tipados y as_of explícito. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Métrica define fuente, fórmula, periodo, moneda y propietario; aplicar autorización antes de agregación; no usar datos ocultos para inferir información.

## 04. Work breakdown y aceptación por bloque
Los identificadores F11.01–F11.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F11.01 — Diccionario de indicadores
- **RF-11.01 / prioridad:** Must.
- **Implementación:** Definir numerador/denominador, fuente, timezone, estados, agrupaciones, unidades y política de datos faltantes.
- **Entregable:** Catálogo versionado.
- **AT-F11.01:** Dos ejecuciones con misma versión y snapshot producen mismo valor.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F11.02 — Consultas y permisos
- **RF-11.02 / prioridad:** Must.
- **Implementación:** Crear vistas/consultas parametrizadas, filtros allowlist, paginación y ámbito de registro/campo.
- **Entregable:** API de métricas y pruebas RLS.
- **AT-F11.02:** Agregación nunca incluye datos de tenant/campus/área no autorizados.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F11.03 — Constructor de dashboards
- **RF-11.03 / prioridad:** Must.
- **Implementación:** Widgets de KPI, tabla, serie, barras y filtros; guardar layouts por rol/usuario; accesibilidad y estados.
- **Entregable:** UI Insights y permisos de edición.
- **AT-F11.03:** Usuario sin edición no cambia dashboard; filtros se aplican consistentemente.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F11.04 — Reportes y exportación
- **RF-11.04 / prioridad:** Must.
- **Implementación:** Generar CSV/XLSX/PDF asíncronos con snapshot, versión, pie de periodo y filtros; links expirables.
- **Entregable:** Worker de reportes y formato seguro.
- **AT-F11.04:** Exportación concilia con dashboard; acceso al enlace requiere autorización.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F11.05 — Rendimiento y frescura
- **RF-11.05 / prioridad:** Must.
- **Implementación:** Índices y agregados materializados si se justifica; informar antigüedad y evitar resultados obsoletos engañosos.
- **Entregable:** Plan de consultas y métricas p95.
- **AT-F11.05:** Reporte grande no bloquea API interactiva; se muestra fecha de corte.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F11.06 — Pruebas de conciliación
- **RF-11.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Fixtures con nulos, periodos, zonas, estados, redondeo y límites; comparación con fuente.
- **Entregable:** Reporte de pruebas y acta.
- **AT-F11.06:** AT-X05/11: totales trazables, exportaciones consistentes y permisos verificados.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-11.01 | F11.01 | AT-F11.01: Diccionario de indicadores | Pendiente |
| RF-11.02 | F11.02 | AT-F11.02: Consultas y permisos | Pendiente |
| RF-11.03 | F11.03 | AT-F11.03: Constructor de dashboards | Pendiente |
| RF-11.04 | F11.04 | AT-F11.04: Reportes y exportación | Pendiente |
| RF-11.05 | F11.05 | AT-F11.05: Rendimiento y frescura | Pendiente |
| RF-11.06 | F11.06 | AT-F11.06: Pruebas de conciliación | Pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F11.01–F11.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F11.01 | — | — | No acreditado | Por asignar |
| F11.02 | — | — | No acreditado | Por asignar |
| F11.03 | — | — | No acreditado | Por asignar |
| F11.04 | — | — | No acreditado | Por asignar |
| F11.05 | — | — | No acreditado | Por asignar |
| F11.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
