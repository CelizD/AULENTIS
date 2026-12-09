# F18 — Quality: calidad, auditorías y acreditaciones

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F10–F12.  
**Situación comprobada / alcance actual:** Plantilla local de evidencias; sin repositorio versionado ni auditorías.

## 01. Objetivo y alcance
Centralizar indicadores, evidencias y planes de mejora sin declarar cumplimiento o acreditación por el software.

**Incluye / límites:** Objetivos, indicadores, evidencias, hallazgos, acciones, encuestas y reportes de cumplimiento.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F10–F12).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** quality_objectives, indicators, targets, evidence_versions, audits, findings, corrective_actions, surveys, review_cycles.

**Interfaces candidatas:** /quality/indicators, /evidence, /audits, /findings, /actions, /reviews; permiso independiente para aprobar. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Evidencia versionada y con procedencia; indicador define periodo y meta; cierre de hallazgo exige verificación independiente según política; no afirmar acreditación automática.

## 04. Work breakdown y aceptación por bloque
Los identificadores F18.01–F18.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F18.01 — Objetivos e indicadores
- **RF-18.01 / prioridad:** Must.
- **Implementación:** Modelar objetivos, metas, fórmula, unidad, periodicidad, fuente y propietario; enlazar F11.
- **Entregable:** Catálogo versionado e historial.
- **AT-F18.01:** Cambio de meta no altera resultados anteriores; indicador sin fuente no se declara cumplido.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F18.02 — Evidencias y documentos
- **RF-18.02 / prioridad:** Must.
- **Implementación:** Subir evidencia autorizada con hash, versión, clasificación, vigencia y revisión; integridad y retención.
- **Entregable:** Repositorio y UI de evidencias.
- **AT-F18.02:** Archivo reemplazado conserva versión anterior; acceso a evidencia privada denegado.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F18.03 — Auditorías y hallazgos
- **RF-18.03 / prioridad:** Must.
- **Implementación:** Planificar auditorías, criterios, alcance, responsables y hallazgos con severidad; relacionar evidencias.
- **Entregable:** API y tablero de auditoría.
- **AT-F18.03:** Hallazgo identifica criterio y evidencia; auditor no puede modificar fuente sin permiso.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F18.04 — Acciones correctivas
- **RF-18.04 / prioridad:** Must.
- **Implementación:** Definir causa, responsable, fecha, plan, seguimiento y verificación; escalamiento F10.
- **Entregable:** Flujo y estados versionados.
- **AT-F18.04:** No se cierra hallazgo sin evidencia de verificación y aprobador válido.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F18.05 — Encuestas y revisiones
- **RF-18.05 / prioridad:** Must.
- **Implementación:** Configurar cuestionarios, cohortes, anonimato según política, agregados y protección de respuestas.
- **Entregable:** Studio templates y reportes.
- **AT-F18.05:** Resultados no revelan respuestas individuales cuando se promete anonimato; grupos pequeños se protegen.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F18.06 — Reporte y aceptación
- **RF-18.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Generar expediente de periodo con fuentes, versiones, hallazgos, acciones y pendientes; revisar permisos y consistencia.
- **Entregable:** E2E y paquete de evidencia.
- **AT-F18.06:** AT-X11/14: indicadores y cierres rastreables; reportes distinguen evidencia de declaración externa.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-18.01 | F18.01 | AT-F18.01: Objetivos e indicadores | Pendiente |
| RF-18.02 | F18.02 | AT-F18.02: Evidencias y documentos | Pendiente |
| RF-18.03 | F18.03 | AT-F18.03: Auditorías y hallazgos | Pendiente |
| RF-18.04 | F18.04 | AT-F18.04: Acciones correctivas | Pendiente |
| RF-18.05 | F18.05 | AT-F18.05: Encuestas y revisiones | Pendiente |
| RF-18.06 | F18.06 | AT-F18.06: Reporte y aceptación | Pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F18.01–F18.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F18.01 | — | — | No acreditado | Por asignar |
| F18.02 | — | — | No acreditado | Por asignar |
| F18.03 | — | — | No acreditado | Por asignar |
| F18.04 | — | — | No acreditado | Por asignar |
| F18.05 | — | — | No acreditado | Por asignar |
| F18.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
