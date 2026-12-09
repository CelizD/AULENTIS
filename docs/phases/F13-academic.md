# F13 — Academic: estructura y gestión académica

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F04, F12.  
**Situación comprobada / alcance actual:** Plantillas locales de horas docentes y horarios; sin modelo académico relacional.

## 01. Objetivo y alcance
Crear catálogos y asignaciones institucionales confiables para alimentar planeación académica y horarios.

**Incluye / límites:** Catálogos, periodos, docentes, grupos y cargas; no sustituir control escolar, inscripciones ni calificaciones oficiales.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F04, F12).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** programs, curriculum_versions, subjects, academic_periods, groups, teachers, availability, teaching_assignments, workload_rules.

**Interfaces candidatas:** /academic/programs, /curricula, /subjects, /periods, /groups, /teachers, /assignments; versionado y scopes de campus. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Una asignación pertenece a un periodo válido; plan publicado conserva historia; disponibilidad con vigencia; carga y pertenencia validadas en servidor.

## 04. Work breakdown y aceptación por bloque
Los identificadores F13.01–F13.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F13.01 — Catálogos y planes
- **RF-13.01 / prioridad:** Must.
- **Implementación:** Modelar carreras, niveles, materias, créditos, planes de estudio versionados y prerrequisitos; validar ciclos.
- **Entregable:** DDL, API y editor de programas.
- **AT-F13.01:** Plan publicado no se altera; prerequisito cíclico o materia externa se rechaza.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F13.02 — Periodos y grupos
- **RF-13.02 / prioridad:** Must.
- **Implementación:** Configurar ciclo, fechas, turnos, grupos y capacidad; estados draft/open/closed/archived y reglas de cierre.
- **Entregable:** API y UI de periodos y grupos.
- **AT-F13.02:** Periodo cerrado no admite nuevas asignaciones sin reapertura autorizada.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F13.03 — Docentes y disponibilidad
- **RF-13.03 / prioridad:** Must.
- **Implementación:** Crear perfil académico mínimo, aptitudes por materia, campus, disponibilidad semanal y excepciones fechadas; vincular RH con permisos.
- **Entregable:** Catálogo docente y editor de disponibilidad.
- **AT-F13.03:** Excepción fechada prevalece; datos privados de RH no aparecen en planeación.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F13.04 — Cargas y asignaciones
- **RF-13.04 / prioridad:** Must.
- **Implementación:** Asignar grupo, materia, docente y horas previstas; validar aptitud, máximo de carga y vigencia; permitir excepción auditada según política.
- **Entregable:** Servicio de carga académica y reportes.
- **AT-F13.04:** Asignación excedida se bloquea o requiere excepción explícita; no se cruza campus sin grant.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F13.05 — Intercambio y conciliación
- **RF-13.05 / prioridad:** Must.
- **Implementación:** Preparar mapeo de identificadores externos y carga inicial por F07; no modificar portales institucionales sin contrato F19.
- **Entregable:** Importaciones de catálogos y reporte de coincidencias.
- **AT-F13.05:** Repetir lote no duplica grupo; identificadores ambiguos se revisan.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F13.06 — Verificación académica
- **RF-13.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Ejecutar escenario sintético de dos campus, periodos y planes; preparar conjunto de restricciones F14.
- **Entregable:** E2E, datos de prueba y acta.
- **AT-F13.06:** Catálogos íntegros, cargas reconciliadas, acceso cruzado denegado.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-13.01 | F13.01 | AT-F13.01: Catálogos y planes | Pendiente |
| RF-13.02 | F13.02 | AT-F13.02: Periodos y grupos | Pendiente |
| RF-13.03 | F13.03 | AT-F13.03: Docentes y disponibilidad | Pendiente |
| RF-13.04 | F13.04 | AT-F13.04: Cargas y asignaciones | Pendiente |
| RF-13.05 | F13.05 | AT-F13.05: Intercambio y conciliación | Pendiente |
| RF-13.06 | F13.06 | AT-F13.06: Verificación académica | Pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F13.01–F13.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F13.01 | — | — | No acreditado | Por asignar |
| F13.02 | — | — | No acreditado | Por asignar |
| F13.03 | — | — | No acreditado | Por asignar |
| F13.04 | — | — | No acreditado | Por asignar |
| F13.05 | — | — | No acreditado | Por asignar |
| F13.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
