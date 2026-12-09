# F25 — Producción, comercialización y operación continua

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F24, F23 y autorización de lanzamiento.  
**Situación comprobada / alcance actual:** Bloqueada: no hay piloto, contrato, infraestructura ni despliegue productivo acreditado.

## 01. Objetivo y alcance
Liberar únicamente módulos aceptados con infraestructura, privacidad, seguridad y soporte verificables.

**Incluye / límites:** Release controlado, servicio comercial y continuidad operativa; no publicar datos o secretos en GitHub.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F24, F23 y autorización de lanzamiento).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** release_manifest, deployment_records, SLOs, backup_catalog, incident_register, support_cases, retention_jobs.

**Interfaces candidatas:** Pipeline CI/CD con entornos protegidos, health checks, monitoreo y runbooks; contrato/SLA y soporte. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Go-live explícito; migraciones compatibles y rollback; separación local/staging/prod; claves rotables; backups restaurables; módulos incompletos deshabilitados en servidor.

## 04. Work breakdown y aceptación por bloque
Los identificadores F25.01–F25.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F25.01 — Gobierno comercial y legal
- **RF-25.01 / prioridad:** Must.
- **Implementación:** Aprobar licencia, marca, contrato, privacidad, procesamiento, retención, precios, SLA y responsabilidades; validar requisitos aplicables.
- **Entregable:** Documentos revisados por responsables y registro de alcance.
- **AT-F25.01:** No operar con datos reales o cobrar sin autorización y condiciones aprobadas.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F25.02 — Infraestructura y secretos
- **RF-25.02 / prioridad:** Must.
- **Implementación:** Aprovisionar DB, API/web, workers, objetos, OIDC, DNS/TLS, redes, secretos, backups y observabilidad.
- **Entregable:** IaC o inventario reproducible y checklist.
- **AT-F25.02:** Entornos aislados; acceso mínimo; secretos no están en repositorio; readiness y alertas activos.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F25.03 — Release y migraciones
- **RF-25.03 / prioridad:** Must.
- **Implementación:** Crear manifiesto de SHA, lockfile, SBOM, migraciones, artefactos y feature flags; desplegar staging, canary si aplica y rollback.
- **Entregable:** Pipeline y release candidate.
- **AT-F25.03:** El artefacto desplegado corresponde al SHA aprobado; migración y rollback ensayados.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F25.04 — Continuidad y monitoreo
- **RF-25.04 / prioridad:** Must.
- **Implementación:** Configurar alertas, backups, restore, guardias, escalamiento, incidentes y métricas SLO; prueba de degradación.
- **Entregable:** Runbooks y evidencia DR.
- **AT-F25.04:** AT-X09/18/19: objetivos acordados medidos; alertas notifican responsables reales.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F25.05 — Soporte y ciclo de vida
- **RF-25.05 / prioridad:** Must.
- **Implementación:** Capacitación, mesa de ayuda, gestión de vulnerabilidades, actualizaciones, exportación/baja y revisiones periódicas.
- **Entregable:** Manual de operación y calendario de mantenimiento.
- **AT-F25.05:** Caso de soporte, revocación y exportación probados; datos retenidos según política.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F25.06 — Liberación y aceptación final
- **RF-25.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Reunión go/no-go, revisar Must, evidencias, UAT, permisos, riesgo residual y rollback; aprobar expansión gradual.
- **Entregable:** Acta go-live, release notes y seguimiento post-lanzamiento.
- **AT-F25.06:** AT-X20: aprobación explícita y monitoreo operativo; si falla una puerta crítica, no desplegar.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-25.01 | F25.01 | AT-F25.01: Gobierno comercial y legal | Pendiente |
| RF-25.02 | F25.02 | AT-F25.02: Infraestructura y secretos | Pendiente |
| RF-25.03 | F25.03 | AT-F25.03: Release y migraciones | Pendiente |
| RF-25.04 | F25.04 | AT-F25.04: Continuidad y monitoreo | Pendiente |
| RF-25.05 | F25.05 | AT-F25.05: Soporte y ciclo de vida | Pendiente |
| RF-25.06 | F25.06 | AT-F25.06: Liberación y aceptación final | Pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F25.01–F25.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F25.01 | — | — | No acreditado | Por asignar |
| F25.02 | — | — | No acreditado | Por asignar |
| F25.03 | — | — | No acreditado | Por asignar |
| F25.04 | — | — | No acreditado | Por asignar |
| F25.05 | — | — | No acreditado | Por asignar |
| F25.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
