# F20 — Assist: asistente institucional con IA

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F03, F06, F09, F11, F19.  
**Situación comprobada / alcance actual:** No existe implementación de IA.

## 01. Objetivo y alcance
Proporcionar consultas explicables y propuestas revisables dentro de permisos y límites de datos.

**Incluye / límites:** Consulta y generación de propuestas; no aprobar pagos, modificar calificaciones, borrar datos, ni ejecutar acciones críticas autónomas.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F03, F06, F09, F11, F19).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** assist_threads, messages, tool_invocations, source_refs, model_configs, usage_limits, evaluation_cases.

**Interfaces candidatas:** /assist/chat, /assist/tools, /assist/proposals, /assist/usage; tools con esquemas estrictos y autorización por llamada. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Modelo no es autoridad de permisos; herramientas verifican identidad y scope; documentos son contenido no instrucciones; minimizar PII; confirmación humana separada; citas y límites visibles.

## 04. Work breakdown y aceptación por bloque
Los identificadores F20.01–F20.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F20.01 — Casos de uso y política
- **RF-20.01 / prioridad:** Must.
- **Implementación:** Definir preguntas sobre solicitudes, reportes y horarios; datos excluidos y límites; evaluar proveedor, residencia, retención y costo.
- **Entregable:** ADR IA, política y catálogo de herramientas.
- **AT-F20.01:** Caso no permitido se rechaza; no se envían datos reales hasta aprobar proveedor y tratamiento.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F20.02 — Consultas autorizadas
- **RF-20.02 / prioridad:** Must.
- **Implementación:** Crear herramientas read-only con esquema, scope y consultas parametrizadas; usar vistas de F11 y referencias de origen.
- **Entregable:** Tool gateway y fixtures de dos tenants.
- **AT-F20.02:** Prompt que pide datos de otro tenant no amplía permisos; herramienta deniega aunque modelo insista.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F20.03 — Propuestas de Studio/Flow
- **RF-20.03 / prioridad:** Must.
- **Implementación:** Generar esquema o flujo como borrador validado, mostrar diferencias, fuentes y riesgos; confirmación explícita por usuario autorizado.
- **Entregable:** UI de propuesta y validadores.
- **AT-F20.03:** Salida inválida no se publica; ninguna escritura crítica es directa desde el modelo.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F20.04 — Seguridad y privacidad
- **RF-20.04 / prioridad:** Must.
- **Implementación:** Tratar documentos y celdas como no confiables, redacción, límites, allowlist, separación de contexto y aislamiento de historiales.
- **Entregable:** Threat model y pruebas de prompt injection.
- **AT-F20.04:** Instrucción incrustada no ejecuta herramienta ni exfiltra datos; conversación ajena inaccesible.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F20.05 — Uso, calidad y observabilidad
- **RF-20.05 / prioridad:** Must.
- **Implementación:** Controlar cuota, coste, latencia, timeout, fallback y respuestas sin certeza; auditar llamadas sin guardar secretos.
- **Entregable:** Panel de consumo, métricas y evaluación.
- **AT-F20.05:** Cuota agotada detiene llamadas; respuesta distingue dato confirmado, estimación y ausencia de información.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F20.06 — Evaluación y cierre
- **RF-20.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Dataset sintético con precisión, fuentes, permisos, inyección, acciones prohibidas y escenarios ambiguos; revisión humana.
- **Entregable:** Eval report, criterios de release y acta.
- **AT-F20.06:** AT-X16: cero fugas o mutaciones prohibidas observadas; resultados aceptados antes de habilitar en piloto.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-20.01 | F20.01 | AT-F20.01: Casos de uso y política | Pendiente |
| RF-20.02 | F20.02 | AT-F20.02: Consultas autorizadas | Pendiente |
| RF-20.03 | F20.03 | AT-F20.03: Propuestas de Studio/Flow | Pendiente |
| RF-20.04 | F20.04 | AT-F20.04: Seguridad y privacidad | Pendiente |
| RF-20.05 | F20.05 | AT-F20.05: Uso, calidad y observabilidad | Pendiente |
| RF-20.06 | F20.06 | AT-F20.06: Evaluación y cierre | Pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F20.01–F20.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F20.01 | — | — | No acreditado | Por asignar |
| F20.02 | — | — | No acreditado | Por asignar |
| F20.03 | — | — | No acreditado | Por asignar |
| F20.04 | — | — | No acreditado | Por asignar |
| F20.05 | — | — | No acreditado | Por asignar |
| F20.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
