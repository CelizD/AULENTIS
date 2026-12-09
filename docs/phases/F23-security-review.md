# F23 — Hardening y auditoría integral de seguridad

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F02–F22; alcance liberado explícito.  
**Situación comprobada / alcance actual:** Política de seguridad y borrador SQL existen; no constituyen auditoría ejecutada.

## 01. Objetivo y alcance
Demostrar seguridad de los módulos implementados antes de cualquier piloto con datos institucionales.

**Incluye / límites:** Revisión técnica, privacidad, recuperación y pruebas autorizadas; sin escaneo de terceros no autorizados.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F02–F22; alcance liberado explícito).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** threat model, asset inventory, SBOM, risk register, findings, incident runbooks, restore evidence.

**Interfaces candidatas:** Suites AT-X01/02/03/04/06/09/10/15/16/19; SAST/SCA/secret scan, DAST en staging autorizado. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Cero hallazgos críticos conocidos abiertos; riesgos altos requieren decisión explícita; auditar permisos y revocación; logs redacted; recuperación demostrada.

## 04. Work breakdown y aceptación por bloque
Los identificadores F23.01–F23.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F23.01 — Amenazas e inventario
- **RF-23.01 / prioridad:** Must.
- **Implementación:** Actualizar diagramas de confianza, clasificación de datos, superficies, flujos externos y riesgos STRIDE o equivalente.
- **Entregable:** Threat model, inventario y matriz controles.
- **AT-F23.01:** Cada riesgo crítico tiene mitigación, dueño, prueba y estado; no se asume cumplimiento legal.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F23.02 — Cadena de suministro
- **RF-23.02 / prioridad:** Must.
- **Implementación:** Fijar lockfile y SBOM, revisar dependencias/licencias, contenedores, secretos, CI permissions y configuración.
- **Entregable:** Informe SCA/SAST/secret scan y remediación.
- **AT-F23.02:** No quedan secretos ni vulnerabilidades críticas conocidas sin resolver; excepciones justificadas.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F23.03 — Autorización y datos
- **RF-23.03 / prioridad:** Must.
- **Implementación:** Probar RLS, RBAC/ABAC, permisos de campo, sesiones revocadas, CSRF, inyección, exportaciones, adjuntos y scopes.
- **Entregable:** Suite negativa multi-tenant y revisión de código.
- **AT-F23.03:** AT-X01/02/10: acceso indebido denegado incluso con IDs adivinados y roles alterados.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F23.04 — Integraciones e IA
- **RF-23.04 / prioridad:** Must.
- **Implementación:** Probar firmas, replay, SSRF, límites, credenciales, prompt injection, fuga de contexto y acciones prohibidas.
- **Entregable:** Reporte de pruebas de integración/IA.
- **AT-F23.04:** AT-X15/16: no se aceptan eventos falsificados ni ampliación de privilegios.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F23.05 — Recuperación e incidentes
- **RF-23.05 / prioridad:** Must.
- **Implementación:** Ejecutar backup/restauración aislada, rotación de secretos y ejercicio de incidente; medir RPO/RTO y comunicaciones.
- **Entregable:** Evidencias, runbooks y registro de tiempos.
- **AT-F23.05:** AT-X09/19: datos conciliados tras restore; responsabilidades y tiempos registrados.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F23.06 — Revisión independiente
- **RF-23.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Autorizar pentest de staging, triage, corregir y repetir pruebas; revisión privacidad y residual risk.
- **Entregable:** Informe, matriz hallazgos y acta seguridad.
- **AT-F23.06:** Sin riesgo crítico abierto; revisión jurídica y seguridad aceptan alcance; no emitir certificación no realizada.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-23.01 | F23.01 | AT-F23.01: Amenazas e inventario | Pendiente |
| RF-23.02 | F23.02 | AT-F23.02: Cadena de suministro | Pendiente |
| RF-23.03 | F23.03 | AT-F23.03: Autorización y datos | Pendiente |
| RF-23.04 | F23.04 | AT-F23.04: Integraciones e IA | Pendiente |
| RF-23.05 | F23.05 | AT-F23.05: Recuperación e incidentes | Pendiente |
| RF-23.06 | F23.06 | AT-F23.06: Revisión independiente | Pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F23.01–F23.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F23.01 | — | — | No acreditado | Por asignar |
| F23.02 | — | — | No acreditado | Por asignar |
| F23.03 | — | — | No acreditado | Por asignar |
| F23.04 | — | — | No acreditado | Por asignar |
| F23.05 | — | — | No acreditado | Por asignar |
| F23.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
