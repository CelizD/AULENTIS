# F24 — Piloto institucional y aceptación de usuarios

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F23 y acuerdo institucional.  
**Situación comprobada / alcance actual:** Bloqueada por ausencia de requerimientos, autorización y responsables de la universidad.

## 01. Objetivo y alcance
Validar procesos reales y valor del producto con una universidad autorizada, sin asumir CESUN como cliente confirmado.

**Incluye / límites:** Piloto limitado a procesos y usuarios acordados; anonimizar inicialmente; no activar módulos no certificados.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F23 y acuerdo institucional).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** pilot_scope, data_mapping, UAT_cases, training_records, issue_register, baseline_metrics, acceptance_record.

**Interfaces candidatas:** Acuerdo de piloto, plan de migración, UAT y soporte; accesos de staging con identidad real solo autorizada. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Consentimientos/base y responsables documentados; migración reconciliada; criterios medibles; rollback y soporte antes de onboarding.

## 04. Work breakdown y aceptación por bloque
Los identificadores F24.01–F24.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F24.01 — Acuerdo y alcance
- **RF-24.01 / prioridad:** Must.
- **Implementación:** Identificar patrocinador, responsables, privacidad y permisos de datos; definir procesos, usuarios, exclusiones y duración.
- **Entregable:** Acuerdo de piloto y RACI.
- **AT-F24.01:** No inicia piloto sin autorización escrita, dueño de datos y alcance definido.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F24.02 — Discovery y datos
- **RF-24.02 / prioridad:** Must.
- **Implementación:** Validar AS-IS/TO-BE, muestras anonimizadas, campos, fórmulas, excepciones y KPI base; mapear sistemas existentes.
- **Entregable:** Inventario firmado y matriz de migración.
- **AT-F24.02:** Muestras con datos personales se manejan según acuerdo; discrepancias se registran.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F24.03 — Migración de prueba
- **RF-24.03 / prioridad:** Must.
- **Implementación:** Preparar staging, importación, conciliación, revisión y rollback; ejecutar con datos aprobados y acceso mínimo.
- **Entregable:** Reporte de lote y plan de reversión.
- **AT-F24.03:** Conteos/valores coinciden o excepciones aprobadas; rollback ensayado.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F24.04 — Capacitación y UAT
- **RF-24.04 / prioridad:** Must.
- **Implementación:** Entrenar roles, ejecutar flujos completos, casos negativos, accesibilidad y manuales; registrar resultados.
- **Entregable:** Guías, evidencia de pruebas y aceptación por usuario.
- **AT-F24.04:** UAT Must pasa; incidencias críticas impiden aceptación.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F24.05 — Medición y soporte
- **RF-24.05 / prioridad:** Must.
- **Implementación:** Medir tiempo, errores y adopción vs línea base sin prometer ahorros; priorizar feedback y soporte.
- **Entregable:** Reporte de piloto y backlog de ajustes.
- **AT-F24.05:** Métricas muestran método y limitaciones; incidentes tienen responsable y resolución.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F24.06 — Go/no-go del piloto
- **RF-24.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Revisar seguridad, datos, criterios de aceptación, riesgos y contrato; decisión explícita de continuar o revertir.
- **Entregable:** Acta firmada y plan de transición.
- **AT-F24.06:** AT-X20: patrocinador acepta resultados; sin aprobación, F24 permanece bloqueada y no hay producción.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-24.01 | F24.01 | AT-F24.01: Acuerdo y alcance | Pendiente |
| RF-24.02 | F24.02 | AT-F24.02: Discovery y datos | Pendiente |
| RF-24.03 | F24.03 | AT-F24.03: Migración de prueba | Pendiente |
| RF-24.04 | F24.04 | AT-F24.04: Capacitación y UAT | Pendiente |
| RF-24.05 | F24.05 | AT-F24.05: Medición y soporte | Pendiente |
| RF-24.06 | F24.06 | AT-F24.06: Go/no-go del piloto | Pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F24.01–F24.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F24.01 | — | — | No acreditado | Por asignar |
| F24.02 | — | — | No acreditado | Por asignar |
| F24.03 | — | — | No acreditado | Por asignar |
| F24.04 | — | — | No acreditado | Por asignar |
| F24.05 | — | — | No acreditado | Por asignar |
| F24.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
