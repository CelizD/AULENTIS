# F04 — Core: instituciones, campus y configuración

**AULENTIS · Plan de implementación v1.0 · Estado:** en desarrollo; fase no cerrada.
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F02, F03.  
**Situación comprobada / alcance actual:** F04.01: servicio de alta, consola de operador local e invitación inicial en desarrollo; ver [evidencias](../progress/F04_INSTITUTIONAL.md). F04.02 CRUD protegido y árbol de consulta; F04.03 membresías y ámbitos; F04.04 preferencias aprobadas; F04.05 selector y panel aprobados; F04.06 implementación de auditoría y recuperación candidata. Ver acta candidata en progress/F04_CLOSURE.md.

## 01. Objetivo y alcance
Permitir onboarding y administración institucional con separación de funciones y jerarquía válida.

**Incluye / límites:** Estructura, membresías, configuración y marca; no incorporar pagos ni suscripciones reales.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F02, F03).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** institutions, campuses, buildings, departments, positions, memberships, settings_versions, branding, entitlements mínimos.

**Interfaces candidatas:** /institutions, /campuses, /departments, /memberships, /settings, /branding; selector de contexto autorizado. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Onboarding transaccional; jerarquía sin ciclos; desactivar conserva históricos; no se borra institución por suspensión; configuración versionada.

## 04. Work breakdown y aceptación por bloque
Los identificadores F04.01–F04.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F04.01 — Onboarding institucional
- **RF-04.01 / prioridad:** Must.
- **Implementación:** Crear institución, campus inicial, administrador invitado y preferencias en una transacción idempotente.
- **Entregable:** Servicio de alta y UI de onboarding.
- **AT-F04.01:** Repetir idempotency key devuelve misma institución; error intermedio no deja huérfanos.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F04.02 — Campus y organigrama
- **RF-04.02 / prioridad:** Must.
- **Implementación:** CRUD de campus, edificios, departamentos y puestos; validar jerarquía, nombres, estado y dependencias.
- **Entregable:** API, tablas y árbol organizacional.
- **AT-F04.02:** Rechazar ciclos, enlaces externos y desactivar unidad con dependencia activa sin resolución.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F04.03 — Membresías y ámbito
- **RF-04.03 / prioridad:** Must.
- **Implementación:** Invitar, asignar roles y ámbitos, suspender y reactivar; proteger último administrador.
- **Entregable:** Pantallas de miembros y matriz de autorización.
- **AT-F04.03:** Administrador de A no invita a B; baja revoca accesos; último administrador no se elimina sin relevo.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F04.04 — Preferencias institucionales
- **RF-04.04 / prioridad:** Must.
- **Implementación:** Versionar locale, zona IANA, moneda MXN/USD, nomenclatura, calendario y marca blanca; auditar cambios.
- **Entregable:** Settings y branding con validaciones.
- **AT-F04.04:** Cambio de zona no modifica instantes históricos; contenido de marca no inyecta HTML.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F04.05 — Selector y panel de administración
- **RF-04.05 / prioridad:** Must.
- **Implementación:** Mostrar solo campus autorizados; cambiar contexto con revalidación y limpiar caché de consultas.
- **Entregable:** UI administración y rutas protegidas.
- **AT-F04.05:** Cambiar tenant no reutiliza registros o caché del anterior.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F04.06 — Auditoría de operaciones
- **RF-04.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Registrar altas, cambios, rechazos y bajas; probar concurrencia, privilegios y recuperación.
- **Entregable:** Suite integrada y acta.
- **AT-F04.06:** AT-X01/02/06; historial preservado al desactivar y reactivar.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-04.01 | F04.01 | AT-F04.01: Onboarding institucional | Servicio y UI sintética implementados; CI pendiente |
| RF-04.02 | F04.02 | AT-F04.02: Campus y organigrama | Implementado; CI pendiente |
| RF-04.03 | F04.03 | AT-F04.03: Membresías y ámbito | Implementado; CI pendiente |
| RF-04.04 | F04.04 | AT-F04.04: Preferencias institucionales | CI 46/46 |
| RF-04.05 | F04.05 | AT-F04.05: Selector y panel de administración | CI 46/46 |
| RF-04.06 | F04.06 | AT-F04.06: Auditoría de operaciones | Implementado; CI pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F04.01–F04.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F04.01 | — | — | No acreditado | Por asignar |
| F04.02 | — | — | No acreditado | Por asignar |
| F04.03 | — | — | No acreditado | Por asignar |
| F04.04 | — | — | No acreditado | Por asignar |
| F04.05 | — | — | No acreditado | Por asignar |
| F04.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
